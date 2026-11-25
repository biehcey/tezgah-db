import { useCallback, useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Plus, SquareTerminal, Table2, X } from 'lucide-react';
import { Onay } from '../ortak/Onay';
import { Dugme } from '../ortak/Dugme';
import { Rozet } from '../ortak/Rozet';
import type { SekmeDurumu } from '../ortak/DurumCubugu';
import { MENU_SEPARATOR, Menu, type MenuEntry, type MenuPosition } from '../ortak/Menu';
import { PLATFORM, kisayol, modalOpen } from '../ortak/pencere';
import type { Connection } from '../../core/baglanti';
import { shortcutKey, tabShortcut, type ShortcutId } from '../../core/kisayollar';
import {
  neighborTab,
  sessionTabs,
  tabsToClose,
  type CloseScope,
  type ConsoleState,
  type OpenTab,
  type SessionTab,
  type TabTarget,
} from '../../core/konsol-sekmeleri';
import type { HistoryEntry } from '../../core/gecmis-filtresi';
import type { TableFilter } from '../../core/tablo-sayfasi';
import { GecmisPaneli } from '../gecmis/GecmisPaneli';
import { catalogKey, type CatalogEntry, type CatalogReason } from '../katalog/kataloglar';
import type { Target } from '../../core/veritabani-secimi';
import { ScriptEkrani } from '../script/ScriptEkrani';
import { TabloSekmesi } from '../tablo/TabloSekmesi';

interface Props {
  state: ConsoleState;
  connections: readonly Connection[];
  onActivate: (id: string) => void;
  onNew: () => void;
  /** Sekmeleri birlikte kapatır; aktif sekme kapanırsa `keep` (sağ tıklanan sekme) kalıyorsa o aktif olur. */
  onClose: (ids: readonly string[], keep: string) => void;
  onScriptChange: (id: string, script: string) => void;
  /** Tablo sekmesinde uygulanan `WHERE` / `ORDER BY`. */
  onTableFilterChange: (id: string, filter: TableFilter) => void;
  onToggleWriteMode: (id: string) => void;
  /** Sekmenin hedef kilidinin nedeni değişti (`null`: hedef değiştirilebilir); sekme kapanınca `null`. */
  onTargetLockChange: (id: string, reason: string | null) => void;
  /** Hedef kilidi olan sekmeler (kimlik → neden): çalışan ya da karar bekleyen, yani açık oturumu olanlar. */
  targetLocks: Readonly<Record<string, string>>;
  /** Hedef başına katalog (bkz. `catalogKey`); aynı hedefteki sekmeler aynı kaydı görür. */
  catalogs: Readonly<Record<string, CatalogEntry>>;
  /** Sekme katalog istedi (ilk çalıştırma, ↻, DDL sonrası tazelendi). */
  onCatalog: (target: Target, reason: CatalogReason) => Promise<unknown>;
  /** "hedefi değiştir": hızlı geçiş paletini açar. */
  onChangeTarget: () => void;
  /** Konsol gizli (ör. bağlantı formu açık); sekmeler ve açık transaction'ları korunur. */
  hidden?: boolean;
  /** Sorgu geçmişi çekmecesi açık mı (Ctrl/Cmd+Alt+E ya da hedef başlığındaki düğme). */
  historyOpen: boolean;
  onCloseHistory: () => void;
  onToggleHistory: () => void;
  /** Sekmenin Durum çubuğu değerleri değişti. */
  onSekmeDurumu: (id: string, durum: SekmeDurumu) => void;
  /** Geçmişten çift tık: kaydın metni yeni sekmede, kaydın hedefiyle. */
  onOpenFromHistory: (entry: HistoryEntry) => void;
  /** Tablo sekmesinden "Konsola aktar": metin, verilen hedefte yeni konsol sekmesinde. */
  onOpenConsole: (hedef: TabTarget | null, metin: string) => void;
  /** Bu oturumda listeden açılan Tablo sekmeleri: ilk sayfa hemen çekilir (geri gelenler "Yükle" bekler). */
  autoLoadTabs?: ReadonlySet<string>;
  /** Arayüz tercihlerinden Sonuç alanının oranı ve daraltılmışlığı; konsol sekmeleri ortak kullanır. */
  sonucOrani: number;
  sonucDaraltilmis: boolean;
  onSonucAlani: ComponentProps<typeof ScriptEkrani>['onSonucAlani'];
}

/** Sekmenin hedefi: bağlantısı hâlâ varsa bağlantı + veritabanı. */
function resolveTarget(hedef: TabTarget | null, connections: readonly Connection[]) {
  const connection = hedef ? connections.find((c) => c.id === hedef.connectionId) : undefined;
  return connection && hedef ? { connection, database: hedef.database } : null;
}

function targetTitle(target: ReturnType<typeof resolveTarget>): string {
  return target ? `${target.connection.name} / ${target.database}` : 'Hedefsiz';
}

/** Şeritteki ad: konsol sekmesinde hedef, Tablo sekmesinde tablo adı. */
function tabTitle(tab: OpenTab, target: ReturnType<typeof resolveTarget>): { ad: string; ipucu: string } {
  const hedef = targetTitle(target);
  return tab.tur === 'tablo' ? { ad: tab.tablo, ipucu: `${hedef} · ${tab.sema}.${tab.tablo}` } : { ad: hedef, ipucu: hedef };
}

/** Birlikte kapatılacak sekmeler ve kapanırsa aktif olacak (sağ tıklanan) sekme. */
interface Closing {
  ids: readonly string[];
  keep: string;
}

/** Sekmenin sağ tık menüsü (IntelliJ'deki gibi); kapatacak sekmesi olmayan öğe pasiftir. */
function tabMenuItems(state: ConsoleState, id: string, close: (id: string, scope: CloseScope) => void): MenuEntry[] {
  const entry = (label: string, scope: CloseScope, shortcut?: ShortcutId): MenuEntry => ({
    label,
    shortcut,
    disabled: tabsToClose(state, id, scope).length === 0,
    onSelect: () => close(id, scope),
  });
  return [
    entry('Kapat', 'bu', 'sekmeyiKapat'),
    entry('Diğer sekmeleri kapat', 'digerleri'),
    entry('Tüm sekmeleri kapat', 'tumu'),
    MENU_SEPARATOR,
    entry('Soldaki sekmeleri kapat', 'soldakiler'),
    entry('Sağdaki sekmeleri kapat', 'sagdakiler'),
  ];
}

/**
 * Sekmeli konsol (ADR-0003): hedef başlığının üstünde sekme şeridi; her konsol sekmesi bir Script
 * editörüdür ve kendi çalıştırma oturumunu tutar. Tüm sekmeler açık kalır, yalnızca aktif olan
 * görünür: arkadaki sekmenin karar bekleyen transaction'ı korunur. Kapanan sekmenin ekranı
 * kaldırılır, çalıştırması kapanır ve transaction geri alınır (ADR-0002).
 */
export function Konsol({
  state,
  connections,
  onActivate,
  onNew,
  onClose,
  onScriptChange,
  onTableFilterChange,
  onToggleWriteMode,
  onTargetLockChange,
  targetLocks,
  catalogs,
  onCatalog,
  onChangeTarget,
  hidden = false,
  historyOpen,
  onCloseHistory,
  onToggleHistory,
  onSekmeDurumu,
  onOpenFromHistory,
  onOpenConsole,
  autoLoadTabs = new Set(),
  sonucOrani,
  sonucDaraltilmis,
  onSonucAlani,
}: Props) {
  const openSessions = new Set(Object.keys(targetLocks));
  const activeTarget = resolveTarget(state.tabs.find((t) => t.id === state.active)?.hedef ?? null, connections);
  /** Tablo sekmesi başına bekleyen değişiklik sayısı; diske yazılmaz. */
  const [pending, setPending] = useState<Readonly<Record<string, number>>>({});
  /** Bekleyen değişikliği olan sekme içerdiği için kapatılmadan önce sorulan sekmeler. */
  const [closing, setClosing] = useState<Closing | null>(null);
  /** Sekmenin sağ tık menüsü. */
  const [menu, setMenu] = useState<(MenuPosition & { id: string; key: number }) | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  // Sekme başına sabit geri çağrılar: sekmenin efektleri her çizimde yeniden çalışmasın.
  const lockChangers = useCallbacksById((id: string, reason: string | null) => onTargetLockChange(id, reason));
  const pendingChangers = useCallbacksById((id: string, count: number) =>
    setPending((p) => {
      if ((p[id] ?? 0) === count) return p;
      const { [id]: _old, ...rest } = p;
      return count === 0 ? rest : { ...rest, [id]: count };
    }),
  );
  const durumChangers = useCallbacksById((id: string, durum: SekmeDurumu) => onSekmeDurumu(id, durum));
  const requestClose = (id: string, scope: CloseScope) => {
    const ids = tabsToClose(state, id, scope);
    if (ids.length === 0) return;
    if (ids.some((i) => (pending[i] ?? 0) > 0)) setClosing({ ids, keep: id });
    else onClose(ids, id);
  };
  const latestRequestClose = useRef(requestClose);
  latestRequestClose.current = requestClose;
  const latestState = useRef(state);
  latestState.current = state;

  // Alt+W / Alt+←→ (macOS ⌃←→): editörün ve grid'in kendi tuşlarından önce, yakalama evresinde.
  useEffect(() => {
    if (hidden) return;
    const onKey = (e: KeyboardEvent) => {
      if (modalOpen()) return;
      const action = tabShortcut(shortcutKey(e), PLATFORM);
      if (!action) return;
      const current = latestState.current;
      if (!current.active) return;
      e.preventDefault();
      e.stopPropagation();
      if (action === 'kapat') return latestRequestClose.current(current.active, 'bu');
      const next = neighborTab(current, action === 'sonraki' ? 1 : -1);
      if (next) onActivate(next);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [hidden, onActivate]);

  const menuTab = menu ? state.tabs.find((t) => t.id === menu.id) : undefined;
  const closingTabs = closing ? state.tabs.filter((t) => closing.ids.includes(t.id) && (pending[t.id] ?? 0) > 0) : [];
  const closingCount = closingTabs.reduce((sum, t) => sum + (pending[t.id] ?? 0), 0);
  return (
    <div className="konsol" hidden={hidden}>
      <div className="konsol-seridi">
        <div role="tablist" aria-label="Konsol sekmeleri" className="konsol-sekmeleri">
          {state.tabs.map((tab) => {
            const target = resolveTarget(tab.hedef, connections);
            const { ad: title, ipucu } = tabTitle(tab, target);
            const active = tab.id === state.active;
            const count = pending[tab.id] ?? 0;
            return (
              <div key={tab.id} className={`konsol-sekmesi${active ? ' aktif' : ''}`}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className="konsol-sekmesi-adi"
                  title={ipucu}
                  onClick={() => onActivate(tab.id)}
                  onAuxClick={(e) => {
                    if (e.button !== 1) return;
                    e.preventDefault();
                    requestClose(tab.id, 'bu');
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setMenu((m) => ({ x: e.clientX, y: e.clientY, id: tab.id, key: (m?.key ?? 0) + 1 }));
                  }}
                >
                  <span
                    className="sekme-rengi"
                    data-testid="sekme-rengi"
                    style={{ backgroundColor: target?.connection.color ?? 'transparent' }}
                    aria-hidden="true"
                  />
                  <span className="sekme-turu" title={tab.tur === 'tablo' ? 'Tablo' : 'Konsol'} aria-hidden="true">
                    {tab.tur === 'tablo' ? <Table2 /> : <SquareTerminal />}
                  </span>
                  {title}
                  {count > 0 && (
                    <Rozet tur="sayi" aria-label={`${count} bekleyen değişiklik`}>
                      {count}
                    </Rozet>
                  )}
                </button>
                <Dugme
                  tur="sade"
                  boyut="kucuk"
                  ikon
                  className="sekme-kapat"
                  aria-label={`${title} sekmesini kapat`}
                  title={`Sekmeyi kapat (${kisayol('sekmeyiKapat')}; Alt+tık: diğerlerini kapat)`}
                  onClick={(e) => requestClose(tab.id, e.altKey ? 'digerleri' : 'bu')}
                >
                  <X aria-hidden="true" />
                </Dugme>
              </div>
            );
          })}
        </div>
        <Dugme tur="sade" ikon className="yeni-sekme" aria-label="Yeni sekme" title="Yeni sekme" onClick={onNew}>
          <Plus aria-hidden="true" />
        </Dugme>
      </div>
      <div className="konsol-govde">
        <div className="konsol-ekrani">
          {state.tabs.length === 0 && <p className="soluk kucuk bos-konsol">Açık sekme yok. “+” ile yeni bir konsol sekmesi açın.</p>}
          {state.tabs.map((tab) => {
            const target = resolveTarget(tab.hedef, connections);
            const key = target && catalogKey({ connectionId: target.connection.id, database: target.database });
            if (tab.tur === 'tablo') {
              return (
                <TabloSekmesi
                  key={tab.id}
                  tab={tab}
                  target={target}
                  autoLoad={autoLoadTabs.has(tab.id)}
                  catalog={key ? catalogs[key] : undefined}
                  onRefreshCatalog={() =>
                    target ? onCatalog({ connectionId: target.connection.id, database: target.database }, 'yenile') : Promise.resolve()
                  }
                  onFilterChange={(filter) => onTableFilterChange(tab.id, filter)}
                  writeMode={tab.yazmaModu}
                  onToggleWriteMode={() => onToggleWriteMode(tab.id)}
                  onTargetLockChange={lockChangers(tab.id)}
                  onPendingChange={pendingChangers(tab.id)}
                  onExportToConsole={(metin) => onOpenConsole(tab.hedef, metin)}
                  onCatalog={(reason) => target && void onCatalog({ connectionId: target.connection.id, database: target.database }, reason)}
                  onDurum={durumChangers(tab.id)}
                  hidden={hidden || tab.id !== state.active}
                />
              );
            }
            return (
              <KonsolSekmesi
                key={tab.id}
                tab={tab}
                target={target}
                catalog={key ? catalogs[key] : undefined}
                onCatalog={onCatalog}
                hidden={tab.id !== state.active}
                sessionTabs={sessionTabs(state, tab.id, openSessions)}
                onActivate={onActivate}
                onScriptChange={onScriptChange}
                onToggleWriteMode={onToggleWriteMode}
                onTargetLockChange={onTargetLockChange}
                onChangeTarget={onChangeTarget}
                sonucOrani={sonucOrani}
                sonucDaraltilmis={sonucDaraltilmis}
                onSonucAlani={onSonucAlani}
                onDurum={durumChangers(tab.id)}
                onHistory={onToggleHistory}
              />
            );
          })}
        </div>
        {historyOpen && (
          <GecmisCekmecesi onClose={onCloseHistory}>
            <GecmisPaneli
              connections={connections}
              activeTarget={activeTarget && { connectionId: activeTarget.connection.id, database: activeTarget.database }}
              onOpen={onOpenFromHistory}
              onClose={onCloseHistory}
            />
          </GecmisCekmecesi>
        )}
      </div>
      {menu && menuTab && (
        <Menu
          key={menu.key}
          x={menu.x}
          y={menu.y}
          label={`${tabTitle(menuTab, resolveTarget(menuTab.hedef, connections)).ad} sekmesi`}
          items={tabMenuItems(state, menu.id, requestClose)}
          onClose={closeMenu}
        />
      )}
      {closing && closingTabs.length > 0 && (
        <Onay
          title={
            closingTabs.length === 1 && closingTabs[0]!.tur === 'tablo'
              ? `“${closingTabs[0]!.tablo}” sekmesi kapatılsın mı?`
              : `${closing.ids.length} sekme kapatılsın mı?`
          }
          description={`${closingCount} bekleyen değişiklik uygulanmadı; ${closing.ids.length === 1 ? 'sekme kapanınca' : 'sekmeler kapanınca'} kaybolur.`}
          confirmLabel="Kapat"
          onConfirm={async () => {
            setClosing(null);
            onClose(closing.ids, closing.keep);
          }}
          onCancel={() => setClosing(null)}
        />
      )}
    </div>
  );
}

/**
 * Sorgu geçmişi çekmecesi: konsolun sağından üste biner, editörü daraltmaz. Esc ve dışına tıklama
 * kapatır; açan düğmeye tıklamak düğmenin kendi işidir (aç/kapat).
 */
function GecmisCekmecesi({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onPointer = (e: MouseEvent) => {
      const hedef = e.target as Element;
      if (ref.current?.contains(hedef) || hedef.closest?.('.gecmis-dugmesi, [role="dialog"], [role="menu"]')) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !modalOpen()) onClose();
    };
    window.addEventListener('mousedown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);
  return (
    <div ref={ref} className="gecmis-cekmecesi">
      {children}
    </div>
  );
}

/** Kimlik başına bir kez kurulan, hep güncel `fn`'i çağıran geri çağrılar. */
function useCallbacksById<A extends unknown[]>(fn: (id: string, ...args: A) => void): (id: string) => (...args: A) => void {
  const latest = useRef(fn);
  latest.current = fn;
  const cache = useRef(new Map<string, (...args: A) => void>());
  return useCallback((id: string) => {
    let cb = cache.current.get(id);
    if (!cb) {
      cb = (...args: A) => latest.current(id, ...args);
      cache.current.set(id, cb);
    }
    return cb;
  }, []);
}

function KonsolSekmesi({
  tab,
  target,
  hidden,
  sessionTabs,
  catalog,
  onCatalog,
  onActivate,
  onScriptChange,
  onToggleWriteMode,
  onTargetLockChange,
  onChangeTarget,
  sonucOrani,
  sonucDaraltilmis,
  onSonucAlani,
  onDurum,
  onHistory,
}: {
  tab: OpenTab;
  target: ReturnType<typeof resolveTarget>;
  hidden: boolean;
  sessionTabs: SessionTab[];
  catalog: CatalogEntry | undefined;
  onCatalog: Props['onCatalog'];
  onDurum: (durum: SekmeDurumu) => void;
  onHistory: () => void;
} & Pick<
  Props,
  'onActivate' | 'onScriptChange' | 'onToggleWriteMode' | 'onTargetLockChange' | 'onChangeTarget' | 'sonucOrani' | 'sonucDaraltilmis' | 'onSonucAlani'
>) {
  const { id } = tab;
  const lockChanged = useCallback((reason: string | null) => onTargetLockChange(id, reason), [id, onTargetLockChange]);
  const scriptChanged = useCallback((script: string) => onScriptChange(id, script), [id, onScriptChange]);
  const connectionId = target?.connection.id;
  const database = target?.database;
  const catalogWanted = useCallback(
    (reason: CatalogReason) => {
      if (connectionId !== undefined && database !== undefined) onCatalog({ connectionId, database }, reason);
    },
    [connectionId, database, onCatalog],
  );
  if (tab.tur !== 'konsol') return null;
  return (
    <ScriptEkrani
      target={target}
      onChangeTarget={onChangeTarget}
      onTargetLockChange={lockChanged}
      script={tab.metin}
      onScriptChange={scriptChanged}
      writeMode={tab.yazmaModu}
      onToggleWriteMode={() => onToggleWriteMode(id)}
      sessionTabs={sessionTabs}
      catalog={catalog}
      onCatalog={catalogWanted}
      onGoToTab={onActivate}
      hidden={hidden}
      sonucOrani={sonucOrani}
      sonucDaraltilmis={sonucDaraltilmis}
      onSonucAlani={onSonucAlani}
      onDurum={onDurum}
      onHistory={onHistory}
    />
  );
}
