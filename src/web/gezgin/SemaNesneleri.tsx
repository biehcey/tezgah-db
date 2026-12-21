import type { KeyboardEvent } from 'react';
import { ArrowDownAZ, Folder, Layers, ListOrdered, SquareFunction, Table2, View, Workflow, Zap, type LucideIcon } from 'lucide-react';
import type { Connection } from '../../core/baglanti';
import { functionDdlRequest, type DdlIstegi } from '../../core/ddl';
import {
  compactRowCount,
  objectLabel,
  schemaFolders,
  type ChildFolderKind,
  type ObjectMark,
  type SchemaChildFolder,
  type SchemaFolder,
  type SchemaFolderKind,
  type SchemaObject,
} from '../../core/gezgin';
import type { CatalogFunction, IndexConstraint, RelationKind } from '../../core/katalog';
import type { CatalogEntry } from '../katalog/kataloglar';
import type { MenuPosition } from '../ortak/Menu';
import { AcKapaOku } from '../ortak/ikonlar';
import { Yukleniyor } from '../ortak/Yukleniyor';
import { schemaFolderKeys, schemaKey } from './anahtarlar';

/** Tablonun (view'ın, materialized view'ın) altındaki bir index ya da trigger. */
export interface SchemaChildRef {
  sema: string;
  /** Index'in ya da trigger'ın ilişkisi. */
  iliski: string;
  tur: ChildFolderKind;
  ad: string;
}

/** Index ya da trigger'ın DDL isteği: aynı ad başka tablolarda da olabilir, tablosuyla seçilir. */
export const childDdlRequest = (child: SchemaChildRef): DdlIstegi => ({
  tur: child.tur === 'indexler' ? 'index' : 'trigger',
  sema: child.sema,
  ad: child.ad,
  tablo: child.iliski,
});

interface Props {
  connection: Connection;
  database: string;
  schema: string;
  /** Veritabanının katalogu; henüz istenmediyse `undefined`. */
  entry: CatalogEntry | undefined;
  /** Arama: düğüm görünüyor mu, düğümün altı süzülmeden mi gösteriliyor. */
  shown: (key: string) => boolean;
  unfiltered: (key: string) => boolean;
  /** Ağacın aç/kapa durumu (arama açtıkları dahil). */
  isOpen: (key: string) => boolean;
  toggle: (key: string, next?: boolean) => void;
  onOpenTable: (connection: Connection, database: string, schema: string, table: string) => void;
  onTableMenu: (connection: Connection, database: string, schema: string, table: string, at: MenuPosition, kind?: RelationKind) => void;
  onSequenceMenu: (connection: Connection, database: string, schema: string, sequence: string, at: MenuPosition) => void;
  /** Fonksiyon ya da prosedür satırına sağ tık. */
  onFunctionMenu: (connection: Connection, database: string, fonksiyon: CatalogFunction, at: MenuPosition) => void;
  /** Index ya da trigger satırına sağ tık (DDL'i göster, Adı kopyala). */
  onChildMenu: (connection: Connection, database: string, child: SchemaChildRef, at: MenuPosition) => void;
  /** DDL görünümünü açan satır tıklaması; `opener` pencere kapanınca odağı geri alır. */
  onShowDdl: (connection: Connection, database: string, istek: DdlIstegi, opener: Element | null) => void;
}

/** Klasör türü başına nesne ikonu ve listenin erişilebilir adı (`public tabloları`). */
const FOLDER_VIEW: Record<SchemaFolderKind, { icon: LucideIcon; liste: string }> = {
  tablolar: { icon: Table2, liste: 'tabloları' },
  gorunumler: { icon: View, liste: 'görünümleri' },
  matviewler: { icon: Layers, liste: "materialized view'ları" },
  fonksiyonlar: { icon: SquareFunction, liste: 'fonksiyonları' },
  prosedurler: { icon: Workflow, liste: 'prosedürleri' },
  sequenceler: { icon: ListOrdered, liste: "sequence'leri" },
};

/** Tablonun altındaki klasör türü başına ikon ve listenin erişilebilir adı (`musteri index'leri`). */
const CHILD_VIEW: Record<ChildFolderKind, { icon: LucideIcon; liste: string }> = {
  // ListOrdered Sequence'ler klasörünün; her türün ayrı ikonu var.
  indexler: { icon: ArrowDownAZ, liste: "index'leri" },
  triggerlar: { icon: Zap, liste: "trigger'ları" },
};

const MARK_TEXT: Record<ObjectMark | IndexConstraint, { metin: string; aciklama: string }> = {
  bolumlu: { metin: 'bölümlü', aciklama: 'Bölümlü tablo' },
  foreign: { metin: 'foreign', aciklama: 'Foreign tablo' },
  aggregate: { metin: 'aggregate', aciklama: 'Aggregate fonksiyonu' },
  window: { metin: 'window', aciklama: 'Window fonksiyonu' },
  pk: { metin: 'PK', aciklama: 'Birincil anahtarın index’i' },
  unique: { metin: 'unique', aciklama: 'Unique constraint’in index’i' },
};

function Mark({ of }: { of: ObjectMark | IndexConstraint | null }) {
  if (!of) return null;
  return (
    <>
      {' '}
      <span className="nesne-isareti" title={MARK_TEXT[of].aciklama}>
        {MARK_TEXT[of].metin}
      </span>
    </>
  );
}

/** Satırda → açar, ← kapatır. */
const arrowToggle = (toggle: (next: boolean) => void) => (e: KeyboardEvent) => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  e.preventDefault();
  toggle(e.key === 'ArrowRight');
};

/**
 * Açık şemanın altı: katalogdaki Şema nesneleri türlerine göre sayılı klasörlerde (boş klasör yok).
 * Klasörler kapalı başlar; ←/→ kapatıp açar. Tablo, view ve materialized view'a tıklamak Tablo
 * sekmesini açar; fonksiyon, prosedür (aşırı yükleme başına `ad(argümanlar)`) ve sequence'e
 * tıklamak DDL görünümünü açar. Tablo ve materialized view (view yalnızca trigger'ı varsa)
 * başındaki okla ya da satırda ←/→ ile genişler; altında Index'ler ve Trigger'lar klasörleri
 * (index ya da trigger'a tıklamak DDL görünümünü açar). Sequence'in yanında bağlı olduğu
 * `tablo.kolon` soluk yazar.
 */
export function SemaNesneleri(props: Props) {
  const { connection, database, schema, entry, shown, unfiltered, isOpen, toggle } = props;
  const folders = entry?.katalog ? schemaFolders(entry.katalog, schema) : [];
  const keys = schemaFolderKeys(connection.id, database, schema);
  const schemaFull = unfiltered(schemaKey(connection.id, database, schema));

  const childFolder = (f: SchemaFolder, n: SchemaObject, c: SchemaChildFolder, parentFull: boolean) => {
    const key = keys.childFolder(f, n, c);
    const expanded = isOpen(key);
    const full = parentFull || unfiltered(key);
    const { icon: Icon, liste } = CHILD_VIEW[c.tur];
    return (
      <li key={c.tur}>
        <button
          type="button"
          className="nesne-klasoru"
          aria-expanded={expanded}
          onClick={() => toggle(key)}
          onKeyDown={arrowToggle((next) => toggle(key, next))}
        >
          <span className="agac-oku" aria-hidden="true">
            <AcKapaOku acik={expanded} />
          </span>
          <Folder aria-hidden="true" className="klasor-ikonu" />
          {c.baslik} <span className="sayi">{c.sayi}</span>
        </button>
        {expanded && (
          <ul aria-label={`${n.ad} ${liste}`} className="agac-tablolari">
            {c.nesneler
              .filter((i) => full || shown(keys.child(f, n, c, i)))
              .map((i) => {
                const child: SchemaChildRef = {
                  sema: schema,
                  iliski: n.ad,
                  tur: c.tur,
                  ad: i.ad,
                };
                return (
                  <li key={i.ad}>
                    <button
                      type="button"
                      className="tablo-adi"
                      title={i.ad}
                      onClick={(e) => props.onShowDdl(connection, database, childDdlRequest(child), e.currentTarget)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.currentTarget.focus();
                        props.onChildMenu(connection, database, child, {
                          x: e.clientX,
                          y: e.clientY,
                        });
                      }}
                    >
                      <span className="tablo-ikonu" aria-hidden="true">
                        <Icon />
                      </span>
                      {i.ad}
                      <Mark of={i.isaret} />
                    </button>
                  </li>
                );
              })}
          </ul>
        )}
      </li>
    );
  };

  const object = (f: SchemaFolder, n: SchemaObject, Icon: LucideIcon, parentFull: boolean) => {
    const key = keys.object(f, n);
    // Yalnızca ilişkiler genişler (Index'ler, Trigger'lar).
    const cocuklar = 'iliski' in n ? n.cocuklar : undefined;
    const expanded = cocuklar !== undefined && isOpen(key);
    const full = parentFull || unfiltered(key);
    const label = objectLabel(n);
    return (
      <li key={label} className={cocuklar ? 'genisleyen-nesne' : undefined}>
        {cocuklar && (
          // Fareyle genişletme; klavyede satırın ←/→'ı aynı işi görür, ok sekme sırasında yok.
          <button type="button" className="nesne-oku" tabIndex={-1} aria-label={`${n.ad} içeriği`} aria-expanded={expanded} onClick={() => toggle(key)}>
            <AcKapaOku acik={expanded} />
          </button>
        )}
        <button
          type="button"
          className="tablo-adi"
          title={`${schema}.${label}`}
          // İlişki Tablo sekmesinde, fonksiyon, prosedür ve sequence DDL görünümünde açılır.
          onClick={(e) => {
            if ('iliski' in n) props.onOpenTable(connection, database, schema, n.ad);
            else if ('fonksiyon' in n) props.onShowDdl(connection, database, functionDdlRequest(n.fonksiyon), e.currentTarget);
            else if ('sequence' in n) props.onShowDdl(connection, database, { tur: 'sequence', sema: schema, ad: n.ad }, e.currentTarget);
          }}
          onKeyDown={cocuklar ? arrowToggle((next) => toggle(key, next)) : undefined}
          onContextMenu={(e) => {
            e.preventDefault();
            // Menüden açılan pencere kapanınca odak bu satıra döner.
            e.currentTarget.focus();
            const at = { x: e.clientX, y: e.clientY };
            if ('iliski' in n) props.onTableMenu(connection, database, schema, n.ad, at, n.iliski.tur);
            else if ('fonksiyon' in n) props.onFunctionMenu(connection, database, n.fonksiyon, at);
            else props.onSequenceMenu(connection, database, schema, n.ad, at);
          }}
        >
          <span className="tablo-ikonu" aria-hidden="true">
            <Icon />
          </span>
          {label}
          {'isaret' in n && <Mark of={n.isaret} />}
          {'sequence' in n && n.sahipEtiketi && (
            <>
              {' '}
              <span className="nesne-isareti" title={n.sequence.sahip?.identity ? 'Identity kolonunun sequence’i' : 'Kolona bağlı (OWNED BY)'}>
                {n.sahipEtiketi}
              </span>
            </>
          )}
          {'iliski' in n && (
            <span className="tablo-sayisi" aria-hidden="true">
              {compactRowCount(n.iliski.reltuples)}
            </span>
          )}
        </button>
        {expanded && (
          <ul aria-label={`${n.ad} içeriği`} className="agac-klasorleri">
            {cocuklar.filter((c) => full || shown(keys.childFolder(f, n, c))).map((c) => childFolder(f, n, c, full))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <>
      {entry?.durum === 'hata' && <p className="uyari-metni kucuk agac-notu">Tablolar okunamadı: {entry.hata}</p>}
      {!entry?.katalog && entry?.durum !== 'hata' && (
        <p className="soluk kucuk agac-notu">
          <Yukleniyor>Tablolar yükleniyor…</Yukleniyor>
        </p>
      )}
      {entry?.katalog && folders.length === 0 && <p className="soluk kucuk agac-notu">Bu şemada nesne yok.</p>}
      {folders.length > 0 && (
        <ul aria-label={`${schema} nesneleri`} className="agac-klasorleri">
          {folders
            .filter((f) => schemaFull || shown(keys.folder(f)))
            .map((f) => {
              const key = keys.folder(f);
              const expanded = isOpen(key);
              const full = schemaFull || unfiltered(key);
              const { icon: Icon, liste } = FOLDER_VIEW[f.tur];
              return (
                <li key={f.tur}>
                  <button
                    type="button"
                    className="nesne-klasoru"
                    aria-expanded={expanded}
                    onClick={() => toggle(key)}
                    onKeyDown={arrowToggle((next) => toggle(key, next))}
                  >
                    <span className="agac-oku" aria-hidden="true">
                      <AcKapaOku acik={expanded} />
                    </span>
                    <Folder aria-hidden="true" className="klasor-ikonu" />
                    {f.baslik} <span className="sayi">{f.sayi}</span>
                  </button>
                  {expanded && (
                    <ul aria-label={`${schema} ${liste}`} className="agac-tablolari">
                      {f.nesneler.filter((n) => full || shown(keys.object(f, n))).map((n) => object(f, n, Icon, full))}
                    </ul>
                  )}
                </li>
              );
            })}
        </ul>
      )}
    </>
  );
}
