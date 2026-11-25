import { describe, expect, it } from 'vitest';
import {
  TABS_VERSION,
  TabsFormatError,
  activateTab,
  closePrompt,
  closeTabs,
  forgetConnection,
  neighborTab,
  openConsoleTab,
  openTableTab,
  parseTabs,
  restoreTabs,
  savedTabs,
  sessionTabs,
  setTabScript,
  setTableFilter,
  setTabTarget,
  tabsToClose,
  toggleWriteMode,
  type ConsoleState,
  type SavedTabs,
} from './konsol-sekmeleri';

const prodHedef = { connectionId: 'p1', database: 'app', schema: 'public' };

const SAVED: SavedTabs = {
  version: TABS_VERSION,
  aktif: 's2',
  sekmeler: [
    { id: 's1', tur: 'konsol', hedef: null, metin: '' },
    { id: 's2', tur: 'konsol', hedef: prodHedef, metin: 'SELECT 1;\nSELECT 2' },
    { id: 's3', tur: 'tablo', hedef: { ...prodHedef, schema: null }, sema: 'public', tablo: 'siparis', where: 'id > 3', orderBy: 'id DESC' },
  ],
};

describe('Sekme kalıcılığı: biçim', () => {
  it('kaydedilen sekmeler sırası, aktif sekmesi ve alanlarıyla geri okunur', () => {
    expect(parseTabs(JSON.parse(JSON.stringify(SAVED)))).toEqual(SAVED);
  });

  it.each([
    ['nesne değil', 'SELECT 1'],
    ['kimliksiz', { tur: 'konsol', hedef: null, metin: 'x' }],
    ['bilinmeyen tür', { id: 'x', tur: 'pencere', hedef: null }],
    ['metinsiz konsol', { id: 'x', tur: 'konsol', hedef: null }],
    ['veritabanısız hedef', { id: 'x', tur: 'konsol', hedef: { connectionId: 'p1' }, metin: '' }],
    ['tablosuz tablo sekmesi', { id: 'x', tur: 'tablo', hedef: null, sema: 'public' }],
    ['aynı kimlikli ikinci sekme', { id: 's1', tur: 'konsol', hedef: null, metin: 'ikinci' }],
  ])('bozuk sekme (%s) atlanır, kalanlar geri gelir', (_, bozuk) => {
    const raw = { ...SAVED, sekmeler: [SAVED.sekmeler[0], bozuk, SAVED.sekmeler[1]] };
    expect(parseTabs(raw).sekmeler.map((t) => t.id)).toEqual(['s1', 's2']);
  });

  it('aktif sekme bulunamazsa ilk sekme aktiftir; sekme yoksa aktif yok', () => {
    expect(parseTabs({ ...SAVED, aktif: 'silinmis' }).aktif).toBe('s1');
    expect(parseTabs({ version: 1, sekmeler: [], aktif: 's1' })).toEqual({ version: 1, sekmeler: [], aktif: null });
  });

  it('tablo sekmesinin boş WHERE ve ORDER BY\'ı varsayılanla gelir', () => {
    const raw = { version: 1, aktif: 't', sekmeler: [{ id: 't', tur: 'tablo', hedef: null, sema: 'public', tablo: 'x' }] };
    expect(parseTabs(raw).sekmeler[0]).toEqual({ id: 't', tur: 'tablo', hedef: null, sema: 'public', tablo: 'x', where: '', orderBy: '' });
  });

  it('nesne olmayan ya da daha yeni sürümlü dosya reddedilir', () => {
    expect(() => parseTabs([])).toThrow(TabsFormatError);
    expect(() => parseTabs({ sekmeler: [] })).toThrow(TabsFormatError);
    expect(() => parseTabs({ ...SAVED, version: TABS_VERSION + 1 })).toThrow(/daha yeni/);
  });
});

describe('Sekme durumu', () => {
  const restored = () => restoreTabs(SAVED, ['p1']);
  const tab = (state: ConsoleState, id: string) => state.tabs.find((t) => t.id === id)!;

  it('geri gelen sekmelerde Yazma kilidi her zaman kapalı', () => {
    expect(restored().tabs.map((t) => t.yazmaModu)).toEqual([false, false, false]);
    expect(restored().active).toBe('s2');
  });

  it('Yazma kilidi sekme başına: bir sekmede açmak diğerini etkilemez', () => {
    const state = openConsoleTab(restored(), 's4', prodHedef);
    const opened = toggleWriteMode(state, 's4');
    expect(tab(opened, 's4').yazmaModu).toBe(true);
    expect(tab(opened, 's2').yazmaModu).toBe(false);
  });

  it('sekmenin hedefi değişince Yazma kilidi kapanır; aynı hedef yeniden seçilince kalır', () => {
    const open = toggleWriteMode(restored(), 's2');
    expect(tab(setTabTarget(open, 's2', prodHedef), 's2').yazmaModu).toBe(true);
    const changed = setTabTarget(open, 's2', { ...prodHedef, database: 'raporlar' });
    expect(tab(changed, 's2')).toMatchObject({ yazmaModu: false, hedef: { database: 'raporlar' } });
  });

  it('Yazma kilidi biçime yazılmaz; kaydedip geri okuyunca kapalı gelir', () => {
    const open = toggleWriteMode(restored(), 's2');
    const saved = savedTabs(open);
    expect(JSON.stringify(saved)).not.toMatch(/yazma/i);
    expect(saved).toEqual(SAVED);
    expect(tab(restoreTabs(parseTabs(JSON.parse(JSON.stringify(saved))), ['p1']), 's2').yazmaModu).toBe(false);
  });

  it('silinmiş bağlantıya işaret eden sekme hedefsiz açılır, metni korunur', () => {
    const state = restoreTabs(SAVED, ['baska']);
    expect(tab(state, 's2')).toMatchObject({ hedef: null, metin: 'SELECT 1;\nSELECT 2' });
    expect(tab(state, 's3').hedef).toBeNull();
  });

  it('yeni sekme aktif sekmenin sağında açılır ve aktif olur', () => {
    const state = openConsoleTab(activateTab(restored(), 's1'), 's4', null);
    expect(state.tabs.map((t) => t.id)).toEqual(['s1', 's4', 's2', 's3']);
    expect(state.active).toBe('s4');
    expect(tab(state, 's4')).toMatchObject({ tur: 'konsol', metin: '', hedef: null, yazmaModu: false });
  });

  it('Tablo sekmesi aktif sekmenin sağında açılır; hedefi, şeması ve tablosuyla diske yazılır ve geri gelir', () => {
    const hedef = { connectionId: 'p1', database: 'app', schema: 'satis' };
    const state = openTableTab(activateTab(restored(), 's1'), 's4', hedef, 'satis', 'Sipariş');
    expect(state.tabs.map((t) => t.id)).toEqual(['s1', 's4', 's2', 's3']);
    expect(state.active).toBe('s4');
    const saved = savedTabs(state);
    expect(saved.sekmeler[1]).toEqual({ id: 's4', tur: 'tablo', hedef, sema: 'satis', tablo: 'Sipariş', where: '', orderBy: '' });
    expect(tab(restoreTabs(parseTabs(JSON.parse(JSON.stringify(saved))), ['p1']), 's4')).toMatchObject({ tur: 'tablo', tablo: 'Sipariş', hedef });
  });

  it('aynı hedefte aynı tablonun sekmesi zaten açıksa yenisi açılmaz, o sekme aktif olur', () => {
    const state = openTableTab(restored(), 's4', { ...prodHedef, schema: 'public' }, 'public', 'siparis');
    expect(state.tabs.map((t) => t.id)).toEqual(['s1', 's2', 's3']);
    expect(state.active).toBe('s3');
    const other = openTableTab(restored(), 's4', { ...prodHedef, database: 'raporlar' }, 'public', 'siparis');
    expect(other.tabs.map((t) => t.id)).toEqual(['s1', 's2', 's4', 's3']);
  });

  it('aktif sekme kapanınca sağındaki, yoksa solundaki aktif olur; son sekme kapanınca aktif yok', () => {
    expect(closeTabs(restored(), ['s2'], 's2').active).toBe('s3');
    expect(closeTabs(activateTab(restored(), 's3'), ['s3'], 's3').active).toBe('s2');
    expect(closeTabs(restored(), ['s1'], 's1')).toMatchObject({ active: 's2' });
    let state = restored();
    for (const id of ['s1', 's2', 's3']) state = closeTabs(state, [id], id);
    expect(state).toEqual({ tabs: [], active: null });
  });

  it.each([
    ['bu', 's2', ['s2']],
    ['digerleri', 's2', ['s1', 's3']],
    ['tumu', 's2', ['s1', 's2', 's3']],
    ['soldakiler', 's2', ['s1']],
    ['sagdakiler', 's2', ['s3']],
    ['soldakiler', 's1', []],
    ['sagdakiler', 's3', []],
    ['digerleri', 'yok', []],
  ] as const)('sağ tık menüsü: %s (%s) kapanacak sekmeler %j', (scope, id, expected) => {
    expect(tabsToClose(restored(), id, scope)).toEqual(expected);
  });

  it('toplu kapatmada aktif sekme kalırsa aktif kalır; kapanırsa sağ tıklanan, o da yoksa en yakın sağdaki aktif olur', () => {
    const fromS1 = activateTab(restored(), 's1');
    expect(closeTabs(restored(), ['s1'], 's1')).toEqual({ tabs: restored().tabs.slice(1), active: 's2' });
    expect(closeTabs(fromS1, ['s1', 's3'], 's2').active).toBe('s2');
    expect(closeTabs(fromS1, ['s1'], 's1').active).toBe('s2');
    expect(closeTabs(activateTab(restored(), 's3'), ['s3'], 's3').active).toBe('s2');
    expect(closeTabs(restored(), ['s1', 's2', 's3'], 's2')).toEqual({ tabs: [], active: null });
  });

  it('kapanacaklar arasında bekleyen değişikliği olan Tablo sekmesi yoksa sorulmaz; varsa başlık kapanan sekme sayısına göre', () => {
    expect(closePrompt(restored(), ['s1', 's3'], {})).toBeNull();
    expect(closePrompt(restored(), ['s1'], { s3: 2 })).toBeNull();
    expect(closePrompt(restored(), ['s3'], { s3: 2 })).toEqual({
      title: '“siparis” sekmesi kapatılsın mı?',
      description: '2 bekleyen değişiklik uygulanmadı; sekme kapanınca kaybolur.',
    });
    expect(closePrompt(restored(), ['s1', 's2', 's3'], { s3: 1 })).toEqual({
      title: '3 sekme kapatılsın mı?',
      description: '1 bekleyen değişiklik uygulanmadı; sekmeler kapanınca kaybolur.',
    });
  });

  it('sonraki/önceki sekme sıraya göre, uçlarda başa/sona sarar; sekme yoksa ya da tek sekmede değişmez', () => {
    expect(neighborTab(restored(), 1)).toBe('s3');
    expect(neighborTab(restored(), -1)).toBe('s1');
    expect(neighborTab(activateTab(restored(), 's3'), 1)).toBe('s1');
    expect(neighborTab(activateTab(restored(), 's1'), -1)).toBe('s3');
    expect(neighborTab({ tabs: [], active: null }, 1)).toBeNull();
    expect(neighborTab(closeTabs(restored(), ['s1', 's3'], 's2'), 1)).toBe('s2');
  });

  it('konsol metni sekmeye yazılır', () => {
    expect(tab(setTabScript(restored(), 's1', 'SELECT 3'), 's1')).toMatchObject({ metin: 'SELECT 3' });
  });

  it('Tablo sekmesinin uygulanan WHERE ve ORDER BY’ı sekmeye ve diske yazılır; konsol sekmesine dokunmaz', () => {
    const state = setTableFilter(restored(), 's3', { where: "ad = 'x'", orderBy: '"ad" DESC' });
    expect(tab(state, 's3')).toMatchObject({ where: "ad = 'x'", orderBy: '"ad" DESC' });
    expect(savedTabs(state).sekmeler[2]).toMatchObject({ where: "ad = 'x'", orderBy: '"ad" DESC' });
    expect(setTableFilter(restored(), 's1', { where: 'x', orderBy: '' }).tabs[0]).toEqual(restored().tabs[0]);
  });

  it('bağlantı silinince ona işaret eden sekmeler hedefsiz kalır', () => {
    const state = forgetConnection(toggleWriteMode(restored(), 's2'), 'p1');
    expect(state.tabs.map((t) => t.hedef)).toEqual([null, null, null]);
    expect(tab(state, 's2').yazmaModu).toBe(false);
  });
});

describe('sessionTabs', () => {
  const tab = (id: string, hedef: { connectionId: string; database: string; schema: string | null } | null) => ({
    id,
    tur: 'konsol' as const,
    hedef,
    metin: '',
    yazmaModu: false,
  });
  const state: ConsoleState = {
    tabs: [
      tab('s1', prodHedef),
      tab('s2', { connectionId: 'd1', database: 'app', schema: null }),
      tab('s3', { ...prodHedef, schema: 'rapor' }),
      tab('s4', { ...prodHedef, database: 'baska' }),
      tab('s5', prodHedef),
      tab('s6', prodHedef),
    ],
    active: 's6',
  };

  it('aynı bağlantı + veritabanında açık oturumu olan diğer sekmeler, şeritteki sırayla', () => {
    expect(sessionTabs(state, 's6', new Set(['s1', 's2', 's3', 's4', 's6']))).toEqual([
      { id: 's1', ad: 'Sekme 1' },
      { id: 's3', ad: 'Sekme 3' },
    ]);
  });

  it('hedefsiz sekmede liste boş', () => {
    expect(sessionTabs({ tabs: [tab('s1', null), tab('s2', null)], active: 's1' }, 's1', new Set(['s2']))).toEqual([]);
  });
});
