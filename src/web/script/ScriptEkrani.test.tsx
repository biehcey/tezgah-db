import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, CONNECTION_LOST } from '../api/client';
import type { ServerEvent } from '../../core/script-calistirma';
import { editorCursorLine, editorScript, gutterMarks, setEditorCursor, setEditorScript } from '../test/eylemler';
import { connection, createFakeApi, createFakeScriptRuns, renderWithApi } from '../test/sahte-api';
import { ScriptEkrani } from './ScriptEkrani';
import { usePreferences } from '../ortak/tercihler';
import type { ArayuzTercihleri } from '../../core/arayuz-tercihleri';

/** Metni, Yazma kilidini ve Sonuç alanı tercihlerini konsolun (sekmenin, uygulamanın) yerine tutan sarmalayıcı. */
function Ekran(
  props: Omit<
    ComponentProps<typeof ScriptEkrani>,
    'script' | 'onScriptChange' | 'writeMode' | 'onToggleWriteMode' | 'sonucOrani' | 'sonucDaraltilmis' | 'onSonucAlani'
  >,
) {
  const [script, setScript] = useState('');
  const [writeMode, setWriteMode] = useState(false);
  const { preferences, update } = usePreferences();
  return (
    <ScriptEkrani
      {...props}
      script={script}
      onScriptChange={setScript}
      writeMode={writeMode}
      onToggleWriteMode={() => setWriteMode((w) => !w)}
      sonucOrani={preferences.sonucOrani}
      sonucDaraltilmis={preferences.sonucDaraltilmis}
      onSonucAlani={update}
    />
  );
}

const DK = 60_000;
const SCRIPT = 'INSERT INTO t VALUES (1);\nSELECT nope FROM t;\nDELETE FROM t';

function setup({ withTarget = true, openRunHistoryFolder = vi.fn(() => Promise.resolve()) } = {}) {
  const user = userEvent.setup();
  const fake = createFakeScriptRuns();
  const target = withTarget ? { connection: connection({ id: 'b1', name: 'Yerel' }), database: 'app' } : null;
  const writePreferences = vi.fn(async (p: ArayuzTercihleri) => p);
  const view = renderWithApi(
    <Ekran target={target} onChangeTarget={() => {}} />,
    createFakeApi({ runScript: fake.runScript, openRunHistoryFolder, writePreferences }),
  );
  return { user, fake, view, openRunHistoryFolder, writePreferences };
}

/** Tüm script'i çalıştıran düğme; "Çalıştır" Çalışacak aralığı çalıştırır. */
const runButton = () => screen.getByRole('button', { name: 'Tümünü çalıştır' });
/** Sonuç alanı: Sonuç sekmeleri, Log ve Değişiklikler tek şeritte. */
const column = () => screen.getByRole('region', { name: 'Sonuç alanı' });
const decision = () => screen.getByRole('region', { name: 'Karar' });
const cards = () => within(column()).queryAllByRole('listitem');
const results = column;
const stripTabs = () => within(column()).queryAllByRole('tab');
/** Yalnızca Sonuç sekmeleri (Log ve Değişiklikler hariç). */
const resultTabs = () => stripTabs().filter((t) => t.textContent !== 'Log' && t.textContent !== 'Değişiklikler');
const selectedTab = () => stripTabs().find((t) => t.getAttribute('aria-selected') === 'true')?.textContent;

async function startRun(script = SCRIPT) {
  const ctx = setup();
  setEditorScript(script);
  await ctx.user.click(runButton());
  return { ...ctx, run: ctx.fake.last() };
}

describe('Script ekranı: çalıştırma başlatma', () => {
  it('hedef yoksa ya da script boşsa Çalıştır devre dışı', () => {
    setup({ withTarget: false });
    setEditorScript('SELECT 1');
    expect(runButton()).toBeDisabled();
  });

  it('boş ya da yalnızca yorum olan script çalıştırılamaz', () => {
    setup();
    expect(runButton()).toBeDisabled();
    setEditorScript('-- yalnızca yorum');
    expect(runButton()).toBeDisabled();
    setEditorScript('SELECT 1');
    expect(runButton()).toBeEnabled();
  });

  it('Çalıştır hedefe ve script\'e çalıştırma açar; ifadeler sırada görünür', async () => {
    const { run } = await startRun();
    expect(run.target).toEqual({ connectionId: 'b1', database: 'app' });
    expect(run.script).toBe(SCRIPT);
    expect(gutterMarks()).toEqual({ 1: '○', 2: '○', 3: '○' });
    expect(cards().map((c) => c.textContent)).toEqual([
      expect.stringContaining('satır 1'),
      expect.stringContaining('satır 2'),
      expect.stringContaining('satır 3'),
    ]);
    // Çalışırken düzenleme ve ikinci çalıştırma yok; İptal var.
    expect(screen.queryByRole('button', { name: 'Çalıştır' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'İptal' })).toBeInTheDocument();
  });

  it('editörde Ctrl/Cmd+Enter çalıştırır; editöre satır eklenmez', async () => {
    const { user, fake } = setup();
    setEditorScript('SELECT 1');
    await user.click(screen.getByRole('textbox'));
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(fake.last()).toMatchObject({ script: 'SELECT 1', deneme: false });
    expect(editorScript()).toBe('SELECT 1');
  });

  it('Ctrl/Cmd+Shift+Enter Dene ile başlar', async () => {
    const { user, fake } = setup();
    setEditorScript('DELETE FROM t');
    await user.click(screen.getByRole('textbox'));
    await user.keyboard('{Meta>}{Shift>}{Enter}{/Shift}{/Meta}');
    expect(fake.last()).toMatchObject({ script: 'DELETE FROM t', deneme: true });
  });

  it('Çalıştır kapalıyken (hedef yok) Ctrl+Enter bir şey yapmaz', async () => {
    const user = userEvent.setup();
    const fake = createFakeScriptRuns();
    renderWithApi(<Ekran target={null} onChangeTarget={() => {}} />, createFakeApi({ runScript: fake.runScript }));
    setEditorScript('SELECT 1');
    await user.click(screen.getByRole('textbox'));
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(fake.runs).toHaveLength(0);
  });
});

describe('Script ekranı: Çalışacak aralık', () => {
  const KARISIK = 'INSERT INTO t VALUES (1);\nVACUUM t;\nSELECT nope\n  FROM t;';
  const rangeButton = () => screen.getByRole('button', { name: 'Çalıştır' });

  it('Ctrl/Cmd+Enter yalnızca imlecin ifadesini gönderir; Ctrl/Cmd+Alt+Enter tüm script’i', async () => {
    const { user, fake } = setup();
    const script = 'DELETE FROM a;\nDELETE FROM b;\nDELETE FROM c;';
    setEditorScript(script);
    setEditorCursor('DELETE FROM b');
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(fake.last()).toMatchObject({ script: 'DELETE FROM b;', deneme: false });
    expect(gutterMarks()).toEqual({ 2: '○' });
    fake.last().emit({ type: 'bitti', sonuc: 'rollback' });

    setEditorCursor('DELETE FROM b');
    await user.keyboard('{Control>}{Alt>}{Enter}{/Alt}{/Control}');
    expect(fake.last()).toMatchObject({ script, deneme: false });
    fake.last().emit({ type: 'bitti', sonuc: 'rollback' });

    setEditorCursor('DELETE FROM c');
    await user.keyboard('{Meta>}{Shift>}{Enter}{/Shift}{/Meta}');
    expect(fake.last()).toMatchObject({ script: 'DELETE FROM c;', deneme: true });
    fake.last().emit({ type: 'bitti', sonuc: 'deneme' });

    setEditorCursor('DELETE FROM c');
    await user.keyboard('{Meta>}{Alt>}{Shift>}{Enter}{/Shift}{/Alt}{/Meta}');
    expect(fake.last()).toMatchObject({ script, deneme: true });
  });

  it('seçim varken Çalıştır seçimi gönderir; Tümünü çalıştır tüm script’i', async () => {
    const { user, fake } = setup();
    setEditorScript('SELECT 1;\nSELECT 2;\nSELECT 3;');
    setEditorCursor('SELECT 2;\nSELECT 3;', { secim: true });
    await user.click(rangeButton());
    expect(fake.last().script).toBe('SELECT 2;\nSELECT 3;');
    fake.last().emit({ type: 'bitti', sonuc: 'rollback' });
    await user.click(runButton());
    expect(fake.last().script).toBe('SELECT 1;\nSELECT 2;\nSELECT 3;');
  });

  it('aralıktaki hata editördeki gerçek satırda işaretlenir; Log satırı da editörün', async () => {
    const { user, fake } = setup();
    setEditorScript('SELECT 1;\n\nSELECT nope\n  FROM t;');
    setEditorCursor('FROM t');
    await user.keyboard('{Control>}{Enter}{/Control}');
    const run = fake.last();
    expect(run.script).toBe('SELECT nope\n  FROM t;');
    // Sunucunun konumu aralığa göredir: `nope` aralığın 1. satırının 8. sütunu.
    run.emit({ type: 'error', i: 0, ms: 1, sqlstate: '42703', mesaj: 'column "nope" does not exist', satir: 1, sutun: 8, bas: 7, bit: 11 });
    expect(gutterMarks()).toEqual({ 3: '✗' });
    expect(document.querySelector('.cm-hata-alti')).toHaveTextContent(/^nope$/);
    expect(cards()[0]).toHaveTextContent('satır 3');
  });

  it('karışık script’te Tümünü çalıştır kapalı; tek ifade imleçle çalıştırılabilir', async () => {
    const { user, fake } = setup();
    setEditorScript(KARISIK);
    setEditorCursor('VACUUM');
    await waitFor(() => expect(runButton()).toBeDisabled());
    expect(rangeButton()).toBeEnabled();
    await user.click(rangeButton());
    expect(fake.last().script).toBe('VACUUM t;');
  });

  // Geri bildirimin Durum çubuğunda görünmesi DurumCubugu.test.tsx'te.
  it('imleçte ifade yoksa hiçbir şey çalışmaz', async () => {
    const { user, fake } = setup();
    setEditorScript('-- not\nSELECT 1;');
    setEditorCursor('-- not');
    expect(rangeButton()).toBeDisabled();
    expect(runButton()).toBeEnabled();
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(fake.runs).toHaveLength(0);
  });

  it('25006 sonrası Transaction teklifi hata alan aralığı yeniden çalıştırır', async () => {
    const { user, fake } = setup();
    setEditorScript('SELECT 1;\nSELECT f();');
    setEditorCursor('SELECT f');
    await user.keyboard('{Control>}{Enter}{/Control}');
    fake.last().emit(
      { type: 'analiz', mod: 'okuma', transactionDisi: [], reddedilenler: [] },
      { type: 'error', i: 0, ms: 1, sqlstate: '25006', mesaj: 'read-only', satir: 1, sutun: 1, bas: 0, bit: 10 },
      { type: 'bitti', sonuc: 'hata' },
    );
    await user.click(screen.getByRole('button', { name: 'Transaction modunda çalıştır' }));
    expect(fake.last()).toMatchObject({ script: 'SELECT f();', zorlaTransaction: true });
    fake.last().emit({ type: 'error', i: 0, ms: 1, sqlstate: '42883', mesaj: 'yok', satir: 1, sutun: 1, bas: 0, bit: 10 });
    expect(gutterMarks()).toEqual({ 2: '✗' });
  });
});

describe('Script ekranı: canlı olaylar', () => {
  it('started ve done satır işaretini ve kartı günceller', async () => {
    const { run } = await startRun();
    run.emit({ type: 'started', i: 0 });
    expect(gutterMarks()).toEqual({ 1: '●', 2: '○', 3: '○' });
    run.emit({ type: 'done', i: 0, rowCount: 1, ms: 3, komut: 'INSERT' });
    expect(gutterMarks()[1]).toBe('✓');
    const card = cards()[0]!;
    expect(card).toHaveTextContent('INSERT');
    expect(card).toHaveTextContent('3 ms');
    expect(card).toHaveTextContent('1 satır etkilendi');
  });

  it('hatada satır kırmızı ve dalgalı çizgili; kalanlar çalıştırılmadı; kartta SQLSTATE ve mesaj', async () => {
    const { run } = await startRun();
    run.emit(
      { type: 'started', i: 0 },
      { type: 'done', i: 0, rowCount: 1, ms: 3, komut: 'INSERT' },
      { type: 'started', i: 1 },
      { type: 'error', i: 1, ms: 1, sqlstate: '42703', mesaj: 'column "nope" does not exist', satir: 2, sutun: 8, bas: 33, bit: 37 },
    );
    expect(gutterMarks()).toEqual({ 1: '✓', 2: '✗', 3: '–' });
    expect(document.querySelectorAll('.cm-hatali-satir')).toHaveLength(1);
    expect(document.querySelector('.cm-hatali-satir')).toHaveTextContent('SELECT nope FROM t;');
    expect(document.querySelector('.cm-hata-alti')).toHaveTextContent('nope');
    expect(cards()[1]).toHaveTextContent('42703');
    expect(cards()[1]).toHaveTextContent('column "nope" does not exist');
    expect(cards()[2]).toHaveTextContent('çalıştırılmadı');
  });

  it('SELECT kartı satır sayısını gösterir; satırlar kartta değil sonuç grid’inde', async () => {
    const { user, run } = await startRun('SELECT g FROM generate_series(1, 750) g');
    run.emit({
      type: 'done',
      i: 0,
      rowCount: 750,
      ms: 9,
      komut: 'SELECT',
      onizleme: { kolonlar: ['g', 'bos'], tipler: [23, 25], satirlar: [['1', null], ['2', null]], dahaVar: true },
    });
    const card = cards()[0]!;
    expect(card).toHaveTextContent('750 satır');
    expect(within(card).queryByRole('grid')).not.toBeInTheDocument();
    // Çalışırken Log açık; sonuç kendi sekmesinde.
    await user.click(resultTabs()[0]!);
    const grid = within(results()).getByRole('grid');
    // Başlıkta kolon adı ve tipi (konsol sonuçlarında da).
    expect(within(grid).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['ginteger', 'bostext']);
    expect(within(grid).getAllByRole('gridcell').map((c) => c.textContent)).toEqual(['1', 'NULL', '2', 'NULL']);
    expect(grid).toHaveAttribute('aria-rowcount', '751');
    expect(results()).toHaveTextContent('750 satır · ilk 2 satır gösteriliyor');
  });

  it('karta tıklayınca editör o satıra gider', async () => {
    const { user, run } = await startRun();
    run.emit({ type: 'started', i: 0 });
    await user.click(within(cards()[2]!).getByRole('button'));
    expect(editorCursorLine()).toBe(3);
  });

  it('İptal sunucuya iptal gönderir', async () => {
    const { user, run } = await startRun();
    await user.click(screen.getByRole('button', { name: 'İptal' }));
    expect(run.sent).toEqual(['iptal']);
    run.emit(
      { type: 'error', i: 0, ms: 5, sqlstate: '57014', mesaj: 'canceling statement due to user request', satir: 1, sutun: 1, bas: 0, bit: 24 },
      { type: 'bitti', sonuc: 'iptal' },
    );
    expect(within(decision()).getByText(/İptal edildi/)).toBeInTheDocument();
    expect(runButton()).toBeEnabled();
  });
});

describe('Script ekranı: Sunucu bildirimleri', () => {
  const notice = (i: number | null, mesaj: string, ek: Partial<Extract<ServerEvent, { type: 'bildirim' }>> = {}): ServerEvent => ({
    type: 'bildirim',
    i,
    seviye: 'NOTICE',
    mesaj,
    ...ek,
  });
  const noticesTab = () => within(column()).queryByRole('tab', { name: /^Bildirimler/ });

  it('bildirim gelmeden sekme yok; gelince "Bildirimler (N)" sekmesinde satır, seviye, DETAIL ve HINT görünür', async () => {
    const { user, run } = await startRun();
    run.emit({ type: 'started', i: 1 });
    expect(noticesTab()).not.toBeInTheDocument();
    run.emit(notice(1, 'merhaba'), notice(1, 'dikkat', { seviye: 'WARNING', detay: 'ayrıntı', ipucu: 'öneri' }));
    expect(noticesTab()).toHaveTextContent('Bildirimler (2)');
    await user.click(noticesTab()!);
    const list = within(column()).getByRole('list', { name: 'Sunucu bildirimleri' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('NOTICE');
    expect(items[0]).toHaveTextContent('satır 2');
    expect(items[0]).toHaveTextContent('merhaba');
    expect(items[1]).toHaveTextContent('WARNING');
    expect(items[1]).toHaveTextContent('ayrıntı');
    expect(items[1]).toHaveTextContent('öneri');
  });

  it('Log’da ifadenin yanında bildirim sayısı; tıklayınca Bildirimler sekmesine gider', async () => {
    const { user, run } = await startRun();
    run.emit({ type: 'started', i: 0 }, notice(0, 'a'), notice(0, 'b'), notice(0, 'c'), { type: 'done', i: 0, rowCount: 1, ms: 1, komut: 'INSERT' });
    expect(selectedTab()).toBe('Log');
    expect(within(cards()[1]!).queryByRole('button', { name: /bildirim/ })).not.toBeInTheDocument();
    await user.click(within(cards()[0]!).getByRole('button', { name: '3 bildirim' }));
    expect(selectedTab()).toBe('Bildirimler (3)');
  });

  it('gösterilmeyen bildirimler sayılır', async () => {
    const { user, run } = await startRun();
    run.emit(notice(0, 'a'), { type: 'bitti', sonuc: 'rollback', bildirimFazlasi: 4 });
    await user.click(noticesTab()!);
    expect(column()).toHaveTextContent('+4 bildirim daha gösterilmedi');
  });
});

describe('Script ekranı: karar kartı', () => {
  it('script bitince Commit ve Rollback sunulur; commit sonucu gösterilir', async () => {
    const { user, run } = await startRun('SELECT 1');
    run.emit({ type: 'done', i: 0, rowCount: 1, ms: 1, komut: 'SELECT' }, { type: 'kararBekleniyor', commitEdilebilir: true, kalanMs: 30 * DK });
    expect(screen.queryByRole('button', { name: 'İptal' })).not.toBeInTheDocument();
    await user.click(within(decision()).getByRole('button', { name: 'Commit' }));
    expect(run.sent).toEqual(['commit']);
    run.emit({ type: 'bitti', sonuc: 'commit' });
    expect(within(decision()).getByText('Commit edildi')).toBeInTheDocument();
    expect(within(decision()).queryByRole('button')).not.toBeInTheDocument();
    expect(runButton()).toBeEnabled();
  });

  it('hatadan sonra yalnızca Rollback vardır', async () => {
    const { user, run } = await startRun('SELECT 1/0');
    run.emit(
      { type: 'error', i: 0, ms: 1, sqlstate: '22012', mesaj: 'division by zero', satir: 1, sutun: 1, bas: 0, bit: 10 },
      { type: 'kararBekleniyor', commitEdilebilir: false, kalanMs: 30 * DK },
    );
    expect(within(decision()).queryByRole('button', { name: 'Commit' })).not.toBeInTheDocument();
    expect(within(decision()).getByText(/yalnızca geri alınabilir/)).toBeInTheDocument();
    await user.click(within(decision()).getByRole('button', { name: 'Rollback' }));
    expect(run.sent).toEqual(['rollback']);
    run.emit({ type: 'bitti', sonuc: 'rollback' });
    expect(within(decision()).getByText(/Geri alındı/)).toBeInTheDocument();
  });

  it('sunucuyla bağlantı koparsa mesaj gösterilir', async () => {
    const { run } = await startRun('SELECT 1');
    run.emit({ type: 'bitti', sonuc: 'hata', mesaj: 'Tezgah sunucusuyla bağlantı koptu; açık transaction sunucuda geri alındı.' });
    expect(within(decision()).getByText(/bağlantı koptu/)).toBeInTheDocument();
    expect(gutterMarks()).toEqual({ 1: '–' });
  });

  it('ekran kapanınca çalıştırma kapatılır (transaction geri alınır)', async () => {
    const { run, view } = await startRun('SELECT 1');
    run.emit({ type: 'kararBekleniyor', commitEdilebilir: true, kalanMs: 30 * DK });
    view.unmount();
    expect(run.closed).toBe(true);
  });

  it('çalıştırma bitince script düzenlenirse satır işaretleri kalkar, log kalır', async () => {
    const { run } = await startRun('SELECT 1');
    run.emit({ type: 'done', i: 0, rowCount: 1, ms: 1, komut: 'SELECT' }, { type: 'kararBekleniyor', commitEdilebilir: true, kalanMs: 30 * DK }, { type: 'bitti', sonuc: 'rollback' });
    setEditorScript('SELECT 2');
    expect(editorScript()).toBe('SELECT 2');
    expect(gutterMarks()).toEqual({});
    expect(cards()).toHaveLength(1);
  });
});

describe('Script ekranı: bekletme göstergesi', () => {
  const indicator = () => screen.queryByRole('button', { name: /oturumu bekletiyorsun/ });
  const list = () => screen.queryByRole('table', { name: 'Bekletilen oturumlar' });
  const blocked: ServerEvent = {
    type: 'bekletilenler',
    oturumlar: [
      { pid: 77, kullanici: 'ali', uygulama: 'psql', beklemeTuru: 'Lock', sorgu: 'UPDATE t SET a = 2', sureSn: 125 },
      { pid: 78, kullanici: null, uygulama: null, beklemeTuru: null, sorgu: null, sureSn: null },
    ],
  };

  it('karar beklerken sayı karar kartında; üzerine gelince liste, yetkisiz alanlar "görünmüyor"', async () => {
    const { user, run } = await startRun('UPDATE t SET a = 1');
    run.emit({ type: 'kararBekleniyor', commitEdilebilir: true, kalanMs: 30 * DK });
    expect(indicator()).not.toBeInTheDocument();

    run.emit(blocked);
    expect(within(decision()).getByRole('button', { name: /oturumu bekletiyorsun/ })).toHaveTextContent('2 oturumu bekletiyorsun');
    expect(list()).not.toBeInTheDocument();

    await user.hover(indicator()!);
    const rows = within(list()!)
      .getAllByRole('row')
      .map((r) => within(r).queryAllByRole('cell').map((c) => c.textContent));
    expect(rows.filter((r) => r.length > 0)).toEqual([
      ['77', 'ali', 'psql', 'Lock', 'UPDATE t SET a = 2', '2 dk 5 sn'],
      ['78', 'görünmüyor', 'görünmüyor', 'görünmüyor', 'görünmüyor', 'görünmüyor'],
    ]);
    await user.unhover(indicator()!);
    expect(list()).not.toBeInTheDocument();
  });

  it('boş liste ve transaction kapanması göstergeyi kaldırır', async () => {
    const { run } = await startRun('UPDATE t SET a = 1');
    run.emit({ type: 'kararBekleniyor', commitEdilebilir: true, kalanMs: 30 * DK }, blocked, { type: 'bekletilenler', oturumlar: [] });
    expect(indicator()).not.toBeInTheDocument();
    run.emit(blocked, { type: 'bitti', sonuc: 'rollback' });
    expect(indicator()).not.toBeInTheDocument();
  });

  it('Okuma’da durum satırında görünür', async () => {
    const { run } = await startRun('SELECT 1');
    run.emit({ type: 'analiz', mod: 'okuma', transactionDisi: [], reddedilenler: [] }, { type: 'okumaAcik', kalanMs: 30 * DK }, blocked);
    const status = screen.getByRole('status', { name: 'Okuma durumu' });
    expect(within(status).getByRole('button', { name: /oturumu bekletiyorsun/ })).toHaveTextContent('2 oturumu bekletiyorsun');
  });
});

describe('Script ekranı: Karar süresi', () => {
  beforeEach(() => {
    // Yalnızca geri sayımın saati sahte; userEvent'in setTimeout'u gerçek kalır.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const countdown = () => within(decision()).queryByRole('timer');
  const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  async function waiting(kalanMs = 5 * DK) {
    const ctx = await startRun('INSERT INTO t VALUES (1)');
    ctx.run.emit({ type: 'done', i: 0, rowCount: 1, ms: 1, komut: 'INSERT' }, { type: 'kararBekleniyor', commitEdilebilir: true, kalanMs });
    return ctx;
  }

  it('son dakikaya kadar geri sayım ve Uzat yok; son dakikada görünür ve işler', async () => {
    await waiting();
    expect(countdown()).not.toBeInTheDocument();
    expect(within(decision()).queryByRole('button', { name: 'Uzat' })).not.toBeInTheDocument();

    tick(4 * DK);
    expect(countdown()).toHaveTextContent('1:00');
    expect(within(decision()).getByRole('button', { name: 'Uzat' })).toBeEnabled();
    tick(18_000);
    expect(countdown()).toHaveTextContent('0:42');
  });

  it('Uzat sunucuya gönderilir; sunucu süreyi yenileyince geri sayım kalkar', async () => {
    const { user, run } = await waiting();
    tick(4.5 * DK);
    await user.click(within(decision()).getByRole('button', { name: 'Uzat' }));
    expect(run.sent).toEqual(['uzat']);
    expect(within(decision()).getByRole('button', { name: 'Uzat' })).toBeDisabled();

    run.emit({ type: 'uzatildi', kalanMs: 5 * DK });
    expect(countdown()).not.toBeInTheDocument();
    tick(4 * DK);
    expect(countdown()).toHaveTextContent('1:00');
  });

  it('süre dolunca düğmeler devre dışı; sunucu geri alınca mesaj gösterilir, log korunur', async () => {
    const { run } = await waiting();
    tick(5 * DK);
    for (const name of ['Commit', 'Rollback', 'Uzat']) {
      expect(within(decision()).getByRole('button', { name })).toBeDisabled();
    }
    run.emit({ type: 'bitti', sonuc: 'sureDoldu', mesaj: 'Süre doldu; transaction geri alındı' });
    expect(within(decision()).getByText('Süre doldu; transaction geri alındı')).toBeInTheDocument();
    expect(within(decision()).queryByRole('button')).not.toBeInTheDocument();
    expect(cards()).toHaveLength(1);
    expect(cards()[0]).toHaveTextContent('INSERT');
  });
});

describe('Script ekranı: Çalıştırma modu', () => {
  const badge = () => screen.getByTitle('Çalıştırma modu');
  const strip = () => screen.queryByRole('note', { name: 'Autocommit uyarısı' });

  it('rozet script yazılırken Transaction, Autocommit ya da Karışık olur', async () => {
    setup();
    expect(badge()).toHaveTextContent('Transaction');
    setEditorScript('VACUUM t;\nCREATE INDEX CONCURRENTLY ix ON t (a)');
    await waitFor(() => expect(badge()).toHaveTextContent('Autocommit'));
    expect(badge()).toHaveClass('autocommit');
    setEditorScript('INSERT INTO t VALUES (1);\nVACUUM t');
    await waitFor(() => expect(badge()).toHaveTextContent('Karışık'));
    expect(badge()).toHaveClass('karisik');
  });

  it('Karışık script\'te Çalıştır devre dışı; transaction dışı ifadeler ⚠ ve turuncu zeminle işaretli', async () => {
    setup();
    setEditorScript('INSERT INTO t VALUES (1);\nVACUUM t;\nSELECT 1');
    await waitFor(() => expect(runButton()).toBeDisabled());
    expect(screen.getByText(/ayrı çalıştır/)).toBeInTheDocument();
    await waitFor(() => expect(gutterMarks()).toEqual({ 2: '⚠' }));
    expect(document.querySelectorAll('.cm-transaction-disi')).toHaveLength(1);
    expect(document.querySelector('.cm-transaction-disi')).toHaveTextContent('VACUUM t;');
  });

  it('reddedilen ifadeler işaretli, nedeni yazılı ve Çalıştır devre dışı', async () => {
    setup();
    setEditorScript('BEGIN;\nSELECT 1;\n\\set x 1');
    await waitFor(() => expect(runButton()).toBeDisabled());
    expect(screen.getByText(/Satır 1: Transaction'ı Tezgah yönetir/)).toBeInTheDocument();
    expect(screen.getByText(/Satır 3: psql meta komutları desteklenmez/)).toBeInTheDocument();
    // Editör işaretleri ayrı bir render'da gelir; düğme önce devre dışı kalabilir.
    await waitFor(() => expect(gutterMarks()).toEqual({ 1: '⛔', 3: '⛔' }));
    expect(document.querySelectorAll('.cm-reddedilen')).toHaveLength(2);
  });

  it('Autocommit\'te başlığın altında kalıcı uyarı şeridi var; Transaction\'da yok', async () => {
    setup();
    setEditorScript('VACUUM t;\nVACUUM u');
    await waitFor(() => expect(strip()).toHaveTextContent('2 ifade anında kalıcı uygulanır, geri alınamaz'));
    setEditorScript('SELECT 1');
    await waitFor(() => expect(strip()).not.toBeInTheDocument());
  });

  it('Autocommit çalıştırması onaysız başlar; karar kartı yok, sonda özet gösterilir', async () => {
    const { run } = await startRun('VACUUM t;\nVACUUM yok;\nVACUUM u');
    expect(run.script).toBe('VACUUM t;\nVACUUM yok;\nVACUUM u');
    run.emit(
      { type: 'analiz', mod: 'autocommit', transactionDisi: [0, 1, 2], reddedilenler: [] },
      { type: 'started', i: 0 },
      { type: 'done', i: 0, rowCount: null, ms: 3, komut: 'VACUUM' },
      { type: 'started', i: 1 },
      { type: 'error', i: 1, ms: 1, sqlstate: '42P01', mesaj: 'relation "yok" does not exist', satir: 2, sutun: 8, bas: 17, bit: 20 },
      { type: 'bitti', sonuc: 'autocommit', ozet: { uygulandi: 1, hatali: 1, calistirilmadi: 1 } },
    );
    expect(within(decision()).getByText('1 ifade kalıcı uygulandı · 1 hatalı · 1 çalıştırılmadı')).toBeInTheDocument();
    expect(within(decision()).queryByRole('button')).not.toBeInTheDocument();
    expect(gutterMarks()).toEqual({ 1: '✓', 2: '✗', 3: '–' });
  });

  it('Autocommit iptal edilince "geri alındı" denmez; özet gösterilir', async () => {
    const { run } = await startRun('VACUUM t;\nVACUUM u');
    run.emit(
      { type: 'analiz', mod: 'autocommit', transactionDisi: [0, 1], reddedilenler: [] },
      { type: 'bitti', sonuc: 'iptal', ozet: { uygulandi: 1, hatali: 1, calistirilmadi: 0 } },
    );
    expect(within(decision()).getByText(/İptal edildi/)).toHaveTextContent('İptal edildi · 1 ifade kalıcı uygulandı · 1 hatalı');
    expect(within(decision()).queryByText(/geri alındı/)).not.toBeInTheDocument();
  });

  it('25001 hatasında kart "tek başına autocommit" ipucunu gösterir', async () => {
    const { run } = await startRun('INSERT INTO t VALUES (1);\nDISCARD ALL');
    run.emit({ type: 'error', i: 1, ms: 1, sqlstate: '25001', mesaj: 'DISCARD ALL cannot run inside a transaction block', satir: 2, sutun: 1, bas: 26, bit: 37 });
    expect(cards()[1]).toHaveTextContent('Bu komut tek başına autocommit olarak çalıştırılmalı.');
    expect(gutterMarks()[2]).toBe('✗');
  });

  it('Autocommit’te sunucuyla bağlantı koparsa "geri alındı" denmez', async () => {
    const { run } = await startRun('VACUUM t');
    run.emit(CONNECTION_LOST);
    expect(within(decision()).getByText(/bağlantı koptu/)).toHaveTextContent('çalışan ifade iptal edildi');
    expect(within(decision()).queryByText(/geri alındı/)).not.toBeInTheDocument();
  });

  it('sunucu reddederse nedeni gösterilir', async () => {
    const { run } = await startRun('SELECT 1');
    run.emit({ type: 'bitti', sonuc: 'reddedildi', mesaj: 'Satır 1: olmaz' });
    expect(within(decision()).getByText('Satır 1: olmaz')).toBeInTheDocument();
  });
});

describe('Script ekranı: Okuma modu', () => {
  const badge = () => screen.getByTitle('Çalıştırma modu');
  const tryButton = () => screen.getByRole('button', { name: 'Tümünü dene' });
  const readStatus = () => screen.queryByRole('status', { name: 'Okuma durumu' });
  const okuma: ServerEvent = { type: 'analiz', mod: 'okuma', transactionDisi: [], reddedilenler: [] };

  it('salt okuyan script’te rozet Okuma; Dene devre dışı ve nedeni yazılı', async () => {
    setup();
    setEditorScript('SELECT 1;\nSHOW search_path');
    await waitFor(() => expect(badge()).toHaveTextContent('Okuma'));
    expect(badge()).toHaveClass('okuma');
    expect(tryButton()).toBeDisabled();
    expect(tryButton()).toHaveAttribute('title', expect.stringContaining('Deneme gerekmez'));
    expect(runButton()).toBeEnabled();
    setEditorScript('SELECT 1;\nDELETE FROM t');
    await waitFor(() => expect(badge()).toHaveTextContent('Transaction'));
    expect(tryButton()).toBeEnabled();
  });

  it('Okuma bitince karar kartı yok; yerinde transaction açık ve kalan süre yazan durum satırı', async () => {
    const { run } = await startRun('SELECT 1');
    run.emit(okuma, { type: 'started', i: 0 }, { type: 'done', i: 0, rowCount: 1, ms: 1, komut: 'SELECT' }, { type: 'okumaAcik', kalanMs: 30 * DK });
    expect(screen.queryByRole('region', { name: 'Karar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Commit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rollback' })).not.toBeInTheDocument();
    expect(readStatus()).toHaveTextContent('transaction açık');
    expect(within(readStatus()!).getByRole('timer')).toHaveTextContent('30:00');
    // Script düzenlenebilir ve yeniden çalıştırılabilir.
    expect(runButton()).toBeEnabled();
  });

  it('yeniden çalıştırma önceki çalıştırmayı kapatır (Okuma transaction’ı geri alınır)', async () => {
    const { user, run } = await startRun('SELECT 1');
    run.emit(okuma, { type: 'okumaAcik', kalanMs: 30 * DK });
    await user.click(runButton());
    expect(run.closed).toBe(true);
  });

  it('transaction kapanınca durum satırı bunu söyler', async () => {
    const { run } = await startRun('SELECT 1');
    run.emit(okuma, { type: 'okumaAcik', kalanMs: 30 * DK }, { type: 'bitti', sonuc: 'okuma', mesaj: "Süre doldu; Okuma transaction'ı kapandı" });
    expect(screen.queryByRole('region', { name: 'Karar' })).not.toBeInTheDocument();
    expect(readStatus()).toHaveTextContent("Süre doldu; Okuma transaction'ı kapandı");
  });

  it('25006 hatasında "Transaction modunda çalıştır" aynı script’i zorlaTransaction ile yeniden çalıştırır', async () => {
    const { user, fake, run } = await startRun("SELECT nextval('s')");
    expect(run.zorlaTransaction).toBeUndefined();
    run.emit(
      okuma,
      { type: 'error', i: 0, ms: 1, sqlstate: '25006', mesaj: 'cannot execute nextval() in a read-only transaction', satir: 1, sutun: 1, bas: 0, bit: 19 },
      { type: 'bitti', sonuc: 'okuma' },
    );
    // Editör sonradan değişse de hata alan script yeniden çalışır.
    setEditorScript("SELECT nextval('s') -- düzenlendi");
    await user.click(within(cards()[0]!).getByRole('button', { name: 'Transaction modunda çalıştır' }));
    expect(fake.runs).toHaveLength(2);
    expect(fake.last()).toMatchObject({ script: "SELECT nextval('s')", zorlaTransaction: true, deneme: false });
    expect(run.closed).toBe(true);
    // Sunucu Transaction modu bildirince karar kartı gelir.
    fake.last().emit({ ...okuma, mod: 'transaction' }, { type: 'kararBekleniyor', commitEdilebilir: true, kalanMs: 30 * DK });
    expect(within(decision()).getByRole('button', { name: 'Commit' })).toBeInTheDocument();
  });

  it('Transaction modunda 25006 (salt okunur prod) düğme getirmez', async () => {
    const { run } = await startRun('INSERT INTO t VALUES (1)');
    run.emit(
      { ...okuma, mod: 'transaction' },
      { type: 'error', i: 0, ms: 1, sqlstate: '25006', mesaj: 'read-only', satir: 1, sutun: 1, bas: 0, bit: 6 },
    );
    expect(screen.queryByRole('button', { name: 'Transaction modunda çalıştır' })).not.toBeInTheDocument();
  });
});

describe('Script ekranı: Çalıştırma kaydı', () => {
  const header = () => screen.getByRole('region', { name: 'Hedef' });

  /** Araç çubuğunun "⋯" menüsünden kayıt klasörü (başlıkta ayrı bağlantı yok). */
  const openFolderFromMenu = async (user: ReturnType<typeof setup>['user']) => {
    await user.click(screen.getByRole('button', { name: 'Diğer eylemler' }));
    await user.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Çalıştırma kayıtları klasörünü aç' }));
  };

  it('"⋯" menüsündeki öğe kayıt klasörünü açar; başlıkta ayrı bir bağlantı yok', async () => {
    const { user, openRunHistoryFolder } = setup();
    expect(within(header()).queryByRole('button', { name: 'Çalıştırma kayıtları klasörünü aç' })).not.toBeInTheDocument();
    await openFolderFromMenu(user);
    expect(openRunHistoryFolder).toHaveBeenCalledOnce();
  });

  it('klasör açılamazsa nedeni araç çubuğunun altında görünür', async () => {
    const { user } = setup({ openRunHistoryFolder: vi.fn(() => Promise.reject(new Error('izin yok'))) });
    await openFolderFromMenu(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('Kayıt klasörü açılamadı: izin yok');
  });

  it('kayıt yazılamazsa çalıştırma sürer; uyarı karar kartında kalır', async () => {
    const { run, user } = await startRun('SELECT 1');
    run.emit({ type: 'uyari', tur: 'kayitYazilamadi', mesaj: 'Çalıştırma kaydı yazılamadı' });
    run.emit({ type: 'started', i: 0 }, { type: 'done', i: 0, rowCount: 1, ms: 1, komut: 'SELECT' });
    run.emit({ type: 'kararBekleniyor', commitEdilebilir: true, kalanMs: 30 * DK });
    expect(within(decision()).getByRole('status')).toHaveTextContent('Çalıştırma kaydı yazılamadı');
    await user.click(within(decision()).getByRole('button', { name: 'Commit' }));
    run.emit({ type: 'bitti', sonuc: 'commit' });
    expect(decision()).toHaveTextContent('Commit edildi');
    expect(within(decision()).getByRole('status')).toHaveTextContent('Çalıştırma kaydı yazılamadı');
  });
});

describe('Script ekranı: prod yazma kilidi', () => {
  const prodTarget = (database = 'app') => ({
    connection: connection({ id: 'p1', name: 'Canlı', envTag: 'prod', color: '#d33' }),
    database,
  });

  function setupProd() {
    const user = userEvent.setup();
    const fake = createFakeScriptRuns();
    const api = createFakeApi({ runScript: fake.runScript });
    const screenFor = (target: ReturnType<typeof prodTarget> | null) => (
      <ApiProvider client={api}>
        <Ekran target={target} onChangeTarget={() => {}} />
      </ApiProvider>
    );
    const view = render(screenFor(prodTarget()));
    const showTarget = (target: ReturnType<typeof prodTarget> | null) => view.rerender(screenFor(target));
    return { user, fake, showTarget };
  }

  const lockButton = () => screen.getByRole('button', { name: /Salt okunur|YAZMA AÇIK/ });

  it('prod hedef 🔒 Salt okunur açılır ve çalıştırma salt okunur gider', async () => {
    const { user, fake } = setupProd();
    expect(lockButton()).toHaveTextContent('Salt okunur');
    expect(lockButton()).toHaveAttribute('aria-pressed', 'false');
    setEditorScript('SELECT 1');
    await user.click(runButton());
    expect(fake.last().yazmaModu).toBe(false);
  });

  it('kilit altında Çalışacak aralık da salt okunur gider; Autocommit aralığı çalıştırılamaz', async () => {
    const { user, fake } = setupProd();
    setEditorScript('SELECT 1;\nINSERT INTO t VALUES (1);\nVACUUM t;');
    setEditorCursor('INSERT');
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(fake.last()).toMatchObject({ script: 'INSERT INTO t VALUES (1);', yazmaModu: false });
    fake.last().emit({ type: 'bitti', sonuc: 'rollback' });
    setEditorCursor('VACUUM');
    const rangeButton = screen.getByRole('button', { name: 'Çalıştır' });
    expect(rangeButton).toBeDisabled();
    expect(rangeButton).toHaveAccessibleDescription(expect.stringContaining("Salt okunur prod'da Autocommit"));
  });

  it('kilit kontrolü tek tanedir ve hedef başlığındadır; yazma açıkken başlık dolu kırmızı ve "YAZMA AÇIK"', async () => {
    const { user } = setupProd();
    const header = screen.getByRole('region', { name: 'Hedef' });
    expect(screen.getAllByText(/Salt okunur|YAZMA AÇIK/)).toHaveLength(1);
    expect(within(header).getByRole('button', { name: 'Salt okunur' })).toBe(lockButton());
    // Kırmızılık hedef grubunu taşıyan konsol araç çubuğunun tamamında.
    const bar = header.closest('.konsol-cubugu');
    expect(bar).toHaveClass('prod');
    expect(bar).not.toHaveClass('yazma-acik');
    await user.click(lockButton());
    expect(screen.getAllByText(/Salt okunur|YAZMA AÇIK/)).toHaveLength(1);
    expect(within(header).getByRole('button', { name: 'YAZMA AÇIK' })).toHaveAttribute('aria-pressed', 'true');
    expect(bar).toHaveClass('yazma-acik');
  });

  it('düğme yazma modunu tek tıkla açar ve kapatır; çalıştırma onaysız yazma moduyla gider', async () => {
    const { user, fake } = setupProd();
    await user.click(lockButton());
    expect(lockButton()).toHaveTextContent('YAZMA AÇIK');
    expect(lockButton()).toHaveAttribute('aria-pressed', 'true');
    setEditorScript('INSERT INTO t VALUES (1)');
    await user.click(runButton());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fake.last().yazmaModu).toBe(true);
    // Ek şerit yok.
    expect(screen.queryByRole('note')).not.toBeInTheDocument();

    fake.last().emit({ type: 'bitti', sonuc: 'iptal' });
    await user.click(lockButton());
    expect(lockButton()).toHaveTextContent('Salt okunur');
    await user.click(runButton());
    expect(fake.last().yazmaModu).toBe(false);
  });

  it('prod olmayan hedefte kilit düğmesi yok ve yazma modu gönderilmez', async () => {
    const { user, fake } = setup();
    expect(screen.queryByRole('button', { name: /Salt okunur|YAZMA AÇIK/ })).not.toBeInTheDocument();
    setEditorScript('SELECT 1');
    await user.click(runButton());
    expect(fake.last().yazmaModu).toBe(false);
  });

  it('salt okunur prod’da Autocommit script’i çalıştırılamaz; yazma modu açılınca çalışır', async () => {
    const { user, fake } = setupProd();
    setEditorScript('VACUUM t');
    await waitFor(() => expect(runButton()).toBeDisabled());
    expect(screen.getByText(/Salt okunur prod'da Autocommit/)).toBeInTheDocument();
    await user.click(lockButton());
    expect(runButton()).toBeEnabled();
    await user.click(runButton());
    expect(fake.last().yazmaModu).toBe(true);
  });

  it('çalıştırma sürerken kilit değiştirilemez', async () => {
    const { user, fake } = setupProd();
    setEditorScript('SELECT 1');
    await user.click(runButton());
    expect(lockButton()).toBeDisabled();
    fake.last().emit({ type: 'kararBekleniyor', commitEdilebilir: true, kalanMs: 5 * DK });
    expect(lockButton()).toBeDisabled();
    fake.last().emit({ type: 'bitti', sonuc: 'rollback' });
    expect(lockButton()).toBeEnabled();
  });
});

describe('Script ekranı: ortam rozeti', () => {
  const rozet = (envTag: 'dev' | 'staging', color: string | null) => {
    renderWithApi(
      <Ekran target={{ connection: connection({ id: 'b1', name: 'Uzak', envTag, color }), database: 'app' }} onChangeTarget={() => {}} />,
      createFakeApi(),
    );
    const { style } = within(screen.getByRole('region', { name: 'Hedef' })).getByText(envTag);
    // jsdom'un varsayılan yazı rengi zaten siyah; rozetin kendi verdiği renkler okunur.
    return { zemin: style.backgroundColor, yazi: style.color };
  };

  it('dev rozeti varsayılan yeşilde siyah yazar', () => {
    expect(rozet('dev', '#16a34a')).toEqual({ zemin: 'rgb(22, 163, 74)', yazi: 'rgb(0, 0, 0)' });
  });

  it('staging rozeti kullanıcının seçtiği koyu renkte beyaz yazar', () => {
    expect(rozet('staging', '#1e3a8a')).toEqual({ zemin: 'rgb(30, 58, 138)', yazi: 'rgb(255, 255, 255)' });
  });

  it('renk verilmemişse etiketin varsayılan rengi kullanılır', () => {
    expect(rozet('staging', null)).toEqual({ zemin: 'rgb(217, 119, 6)', yazi: 'rgb(0, 0, 0)' });
  });
});

describe('Script ekranı: prod’da deneme', () => {
  const strip = () => screen.queryByRole('note', { name: 'Deneme yan etki uyarısı' });

  function setupTarget(envTag: 'prod' | 'staging') {
    const user = userEvent.setup();
    const fake = createFakeScriptRuns();
    const api = createFakeApi({ runScript: fake.runScript });
    const screenFor = (tag: 'prod' | 'staging') => (
      <ApiProvider client={api}>
        <Ekran target={{ connection: connection({ id: 'p1', name: 'Canlı', envTag: tag }), database: 'app' }} onChangeTarget={() => {}} />
      </ApiProvider>
    );
    const view = render(screenFor(envTag));
    return { user, fake, showTarget: (tag: 'prod' | 'staging') => view.rerender(screenFor(tag)) };
  }

  it('salt okunur prod’da Dene onaysız başlar; deneme sürdükçe ve bitince kapatılamayan yan etki şeridi', async () => {
    const { user, fake } = setupTarget('prod');
    setEditorScript('UPDATE t SET a = 1');
    expect(strip()).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Dene' }));
    expect(fake.last()).toMatchObject({ deneme: true, yazmaModu: false });
    expect(strip()).toHaveTextContent(
      "Deneme prod'da çalışır: satır kilitleri alır, sequence'ler ilerler (nextval geri alınmaz), tetikleyici/FDW/dblink dış etkileri geri alınmaz.",
    );
    expect(within(strip()!).queryByRole('button')).toBeNull();
    fake.last().emit({ type: 'bitti', sonuc: 'deneme' });
    expect(await screen.findByText(/Deneme geri alındı/)).toBeInTheDocument();
    expect(strip()).toBeInTheDocument();

    // Normal çalıştırmada şerit yok.
    await user.click(runButton());
    expect(strip()).toBeNull();
  });

  it('prod dışında şerit yok; hedef sonradan prod’a değişse de o deneme için çıkmaz', async () => {
    const { user, fake, showTarget } = setupTarget('staging');
    setEditorScript('UPDATE t SET a = 1');
    await user.click(screen.getByRole('button', { name: 'Dene' }));
    expect(strip()).toBeNull();
    fake.last().emit({ type: 'bitti', sonuc: 'deneme' });
    await screen.findByText(/Deneme geri alındı/);
    showTarget('prod');
    expect(strip()).toBeNull();
  });
});

describe('Script ekranı: Deneme modu', () => {
  const tryButton = () => screen.getByRole('button', { name: 'Tümünü dene' });
  const tabs = () => within(column()).getAllByRole('tab').map((t) => [t.textContent, t.getAttribute('aria-selected')]);
  const changes = () => within(column()).getByRole('tabpanel', { name: 'Değişiklikler' });
  const DML = 'UPDATE t SET a = 1;\nSELECT a FROM t;\nINSERT INTO t VALUES (9);\nDELETE FROM t WHERE id = 2';

  async function startTry(script = DML) {
    const ctx = setup();
    setEditorScript(script);
    await ctx.user.click(tryButton());
    return { ...ctx, run: ctx.fake.last() };
  }

  it('normal çalıştırmada yalnızca Log sekmesi var', async () => {
    const { run } = await startRun();
    expect(run.deneme).toBe(false);
    expect(tabs()).toEqual([['Log', 'true']]);
  });

  it('Dene denemeyi başlatır; Değişiklikler varsayılan, Log da var', async () => {
    const { user, run } = await startTry();
    expect(run).toMatchObject({ deneme: true, script: DML });
    expect(tabs()).toEqual([
      ['Log', 'false'],
      ['Değişiklikler', 'true'],
    ]);
    await user.click(within(column()).getByRole('tab', { name: 'Log' }));
    expect(tabs()).toEqual([
      ['Log', 'true'],
      ['Değişiklikler', 'false'],
    ]);
    expect(cards()).toHaveLength(4);
  });

  it('Değişiklikler ifade başına DML önizlemesini ve satır sayısını gösterir; SELECT sonucu sonuç sekmesinde', async () => {
    const { user, run } = await startTry();
    run.emit(
      { type: 'done', i: 0, rowCount: 250, ms: 3, komut: 'UPDATE', degisiklik: { kolonlar: ['id', 'a'], satirlar: [['1', '1'], ['2', null]] } },
      { type: 'done', i: 1, rowCount: 1, ms: 1, komut: 'SELECT', onizleme: { kolonlar: ['a'], satirlar: [['secilen']] } },
      { type: 'done', i: 2, rowCount: 1, ms: 1, komut: 'INSERT', degisiklik: { kolonlar: ['id', 'a'], satirlar: [['9', null]] } },
      { type: 'done', i: 3, rowCount: 0, ms: 1, komut: 'DELETE', degisiklik: { kolonlar: ['id', 'a'], satirlar: [] } },
      { type: 'bitti', sonuc: 'deneme' },
    );
    const sections = within(changes()).getAllByRole('article');
    expect(sections.map((s) => within(s).getByRole('heading').textContent)).toEqual([
      'UPDATE · satır 1 · 250 satır güncellendi',
      'INSERT · satır 3 · 1 satır eklendi',
      'DELETE · satır 4 · 0 satır silindi',
    ]);
    expect(sections[0]).toHaveTextContent('ilk 100 satır gösteriliyor');
    expect(within(sections[0]!).getAllByRole('row')).toHaveLength(3);
    expect(within(sections[2]!).queryByRole('table')).not.toBeInTheDocument();
    expect(changes()).not.toHaveTextContent('secilen');

    await user.click(within(column()).getByRole('tab', { name: 'SELECT · satır 2' }));
    expect(within(results()).getByRole('grid')).toHaveTextContent('secilen');
    await user.click(within(column()).getByRole('tab', { name: 'Log' }));
    expect(cards()[1]).toHaveTextContent('1 satır');
    // DML'in satırları Log'da tekrarlanmaz; satır sayısı yeter.
    expect(cards()[0]).toHaveTextContent('250 satır etkilendi');
    expect(within(cards()[0]!).queryByRole('table')).not.toBeInTheDocument();
  });

  describe('önce/sonra farkı', () => {
    const MUSTERI = { oid: '100', ad: 'public.musteri' };
    const NONE = { eklendi: 0, guncellendi: 0, silindi: 0 };
    const fark = (satirlar: { once: (string | null)[] | null; sonra: (string | null)[] | null }[], gorulmeyen = NONE) => ({
      tablo: MUSTERI,
      kolonlar: ['id', 'ad', 'sehir'],
      anahtar: ['id'],
      satirlar,
      gorulmeyen,
    });
    const section = () => within(changes()).getByRole('region', { name: 'public.musteri' });

    it('tabloya göre gruplanır: sayılar, eklenen/silinen satır ve yalnızca değişen hücrede eski değer üstü çizili', async () => {
      const { run } = await startTry();
      run.emit(
        { type: 'done', i: 0, rowCount: 1, ms: 3, komut: 'UPDATE', fark: fark([{ once: ['1', 'Ali', 'İzmir'], sonra: ['1', 'Ali', 'Ankara'] }]) },
        { type: 'done', i: 1, rowCount: 1, ms: 1, komut: 'SELECT', onizleme: { kolonlar: ['a'], satirlar: [['1']] } },
        { type: 'done', i: 2, rowCount: 1, ms: 1, komut: 'INSERT', fark: fark([{ once: null, sonra: ['9', 'Can', null] }]) },
        { type: 'done', i: 3, rowCount: 1, ms: 1, komut: 'DELETE', fark: fark([{ once: ['2', 'Ayşe', 'Bursa'], sonra: null }]) },
        { type: 'bitti', sonuc: 'deneme' },
      );
      expect(within(section()).getByRole('heading')).toHaveTextContent('public.musteri+1 eklendi · ~1 güncellendi · −1 silindi');
      const [, updated, inserted, deleted] = within(section()).getAllByRole('row');
      const cells = (row: HTMLElement) => within(row).getAllByRole('cell');
      expect(cells(updated!).map((c) => c.textContent)).toEqual(['~', '1', 'Ali', 'İzmirAnkara']);
      expect(within(cells(updated!)[3]!).getByRole('deletion')).toHaveTextContent('İzmir');
      expect(within(cells(updated!)[2]!).queryByRole('deletion')).not.toBeInTheDocument();
      expect(cells(inserted!).map((c) => c.textContent)).toEqual(['+', '9', 'Can', 'NULL']);
      expect(inserted).toHaveClass('eklendi');
      expect(cells(deleted!).map((c) => c.textContent)).toEqual(['−', '2', 'Ayşe', 'Bursa']);
      expect(deleted).toHaveClass('silindi');
      // Farkı olan DML için ayrıca ifade kartı yok.
      expect(within(changes()).queryByRole('article')).not.toBeInTheDocument();
    });

    it('100 satırdan fazlası "… N satır daha" ile söylenir', async () => {
      const { run } = await startTry('UPDATE t SET a = 1');
      const rows = Array.from({ length: 100 }, (_, i) => ({ once: [String(i), 'a', null], sonra: [String(i), 'b', null] }));
      run.emit({ type: 'done', i: 0, rowCount: 130, ms: 3, komut: 'UPDATE', fark: fark(rows, { ...NONE, guncellendi: 30 }) }, { type: 'bitti', sonuc: 'deneme' });
      expect(within(section()).getByRole('heading')).toHaveTextContent('~130 güncellendi');
      expect(section()).toHaveTextContent('… 30 satır daha');
      expect(within(section()).getAllByRole('row')).toHaveLength(101);
    });

    it('DDL’in şema farkı tablonun bölümünde', async () => {
      const { run } = await startTry('ALTER TABLE musteri ADD COLUMN son_giris timestamptz');
      const kolon = (no: number, ad: string, tip: string) => ({ no, ad, tip, bos: true, varsayilan: null });
      run.emit(
        {
          type: 'done',
          i: 0,
          rowCount: null,
          ms: 3,
          komut: 'ALTER TABLE',
          sema: [
            { oid: '100', once: { ad: 'public.musteri', kolonlar: [kolon(1, 'id', 'integer')] }, sonra: { ad: 'public.musteri', kolonlar: [kolon(1, 'id', 'integer'), kolon(2, 'son_giris', 'timestamp with time zone')] } },
          ],
        },
        { type: 'bitti', sonuc: 'deneme' },
      );
      expect(within(section()).getByRole('list', { name: 'Şema farkı' })).toHaveTextContent('+ kolon son_giris timestamp with time zone NULL');
      expect(within(section()).queryByRole('table')).not.toBeInTheDocument();
    });

    it('tablo bölümleri ve yedek kartları script sırasıyla dizilir', async () => {
      const { run } = await startTry();
      run.emit(
        { type: 'done', i: 0, rowCount: 1, ms: 3, komut: 'UPDATE', degisiklik: { kolonlar: ['id'], satirlar: [['1']] }, farkYok: 'anahtar' },
        { type: 'done', i: 2, rowCount: 1, ms: 1, komut: 'INSERT', fark: fark([{ once: null, sonra: ['9', 'Can', null] }]) },
        { type: 'done', i: 3, rowCount: 1, ms: 1, komut: 'DELETE', degisiklik: { kolonlar: ['id'], satirlar: [['2']] }, farkYok: 'anahtar' },
        { type: 'bitti', sonuc: 'deneme' },
      );
      const blocks = within(changes()).getAllByRole('heading').map((h) => h.textContent);
      expect(blocks).toEqual([
        'UPDATE · satır 1 · 1 satır güncellendi',
        'public.musteri+1 eklendi',
        'DELETE · satır 4 · 1 satır silindi',
      ]);
    });

    it('yedeğe düşen ifade nedenini söyleyen notla önizlenir', async () => {
      const { run } = await startTry();
      run.emit(
        { type: 'done', i: 0, rowCount: 1, ms: 3, komut: 'UPDATE', degisiklik: { kolonlar: ['id'], satirlar: [['1']] }, farkYok: 'surum' },
        { type: 'bitti', sonuc: 'deneme' },
      );
      const [card] = within(changes()).getAllByRole('article');
      expect(within(card!).getByRole('note')).toHaveTextContent('Sunucu PostgreSQL 18’den eski');
    });
  });

  it('karar kartı yerine "deneme geri alındı" özeti; Commit/Rollback yok', async () => {
    const { run } = await startTry();
    run.emit({ type: 'done', i: 0, rowCount: 1, ms: 3, komut: 'UPDATE', degisiklik: { kolonlar: ['id'], satirlar: [['1']] } });
    run.emit({ type: 'bitti', sonuc: 'deneme' });
    expect(within(decision()).getByText('Deneme geri alındı; hiçbir şey kalıcı yazılmadı')).toBeInTheDocument();
    expect(within(decision()).queryByRole('button')).not.toBeInTheDocument();
    expect(tryButton()).toBeEnabled();
  });

  it('hata: banner’da hatalı satır ve SQLSTATE, altında hataya kadar olan önizlemeler; sonuç yine geri alındı', async () => {
    const { user, run } = await startTry();
    run.emit(
      { type: 'done', i: 0, rowCount: 1, ms: 3, komut: 'UPDATE', degisiklik: { kolonlar: ['id'], satirlar: [['1']] } },
      { type: 'done', i: 1, rowCount: 1, ms: 1, komut: 'SELECT', onizleme: { kolonlar: ['a'], satirlar: [['1']] } },
      { type: 'error', i: 2, ms: 1, sqlstate: '23505', mesaj: 'duplicate key', satir: 3, sutun: 1, bas: 37, bit: 61 },
      { type: 'bitti', sonuc: 'deneme' },
    );
    // Hatada Log açılır; Değişiklikler hataya kadar olanları gösterir.
    expect(within(column()).getByRole('tab', { name: 'Log' })).toHaveAttribute('aria-selected', 'true');
    await user.click(within(column()).getByRole('tab', { name: 'Değişiklikler' }));
    expect(within(changes()).getByRole('alert')).toHaveTextContent('Satır 3 · 23505 · duplicate key');
    expect(within(changes()).getAllByRole('article').map((s) => within(s).getByRole('heading').textContent)).toEqual([
      'UPDATE · satır 1 · 1 satır güncellendi',
    ]);
    expect(within(decision()).getByText('Deneme hatada durdu; geri alındı')).toBeInTheDocument();
    expect(gutterMarks()).toEqual({ 1: '✓', 2: '✓', 3: '✗', 4: '–' });
  });

  it('Autocommit script’i denenemez; nedeni Dene’nin açıklamasında, Çalıştır açık', async () => {
    setup();
    setEditorScript('VACUUM t;\nVACUUM u');
    await waitFor(() => expect(tryButton()).toBeDisabled());
    expect(runButton()).toBeEnabled();
    expect(tryButton()).toHaveAccessibleDescription(
      'Satır 1: Transaction dışı komut Deneme modunda çalıştırılamaz; geri alınamaz.\nSatır 2: Transaction dışı komut Deneme modunda çalıştırılamaz; geri alınamaz.',
    );
    // Normal çalıştırmanın önünde engel yok; editörün altında liste çıkmaz.
    expect(screen.queryByText(/Deneme modunda çalıştırılamaz/)).not.toBeInTheDocument();
  });

  it('Karışık script’te transaction dışı ifadeler işaretli; Dene de Çalıştır da kapalı', async () => {
    setup();
    setEditorScript('UPDATE t SET a = 1;\nVACUUM t');
    await waitFor(() => expect(tryButton()).toBeDisabled());
    expect(runButton()).toBeDisabled();
    await waitFor(() => expect(gutterMarks()).toEqual({ 2: '⚠' }));
    expect(tryButton()).toHaveAccessibleDescription(expect.stringContaining('Satır 2: Transaction dışı komut Deneme modunda'));
  });
});

describe('Script ekranı: sonuç sekmeleri', () => {
  const page = (deger: string) => ({ kolonlar: ['a'], tipler: [25], satirlar: [[deger]], dahaVar: false });

  it('çalıştırmadan önce sonuç sekmesi yok', () => {
    setup();
    expect(resultTabs()).toEqual([]);
    expect(results()).toHaveTextContent('SELECT sonuçları burada açılır');
  });

  it('her SELECT kendi sonuç sekmesinde; satır döndürmeyen ifadenin sekmesi yok; sekme seçilince grid’i görünür', async () => {
    const { user, run } = await startRun('SELECT 1;\nINSERT INTO t VALUES (1);\nSELECT 2');
    run.emit(
      { type: 'done', i: 0, rowCount: 1, ms: 1, komut: 'SELECT', onizleme: page('bir') },
      { type: 'done', i: 1, rowCount: 1, ms: 1, komut: 'INSERT' },
      { type: 'done', i: 2, rowCount: 1, ms: 1, komut: 'SELECT', onizleme: page('iki') },
      { type: 'okumaAcik', kalanMs: DK },
    );
    expect(resultTabs().map((t) => t.textContent)).toEqual(['SELECT · satır 1', 'SELECT · satır 3']);
    expect(resultTabs()[1]).toHaveAttribute('aria-selected', 'true');
    expect(within(results()).getByRole('grid')).toHaveTextContent('iki');
    await user.click(resultTabs()[0]!);
    expect(within(results()).getByRole('grid')).toHaveTextContent('bir');
    expect(resultTabs()[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('şerit (Sonuç sekmeleri ve Log) oklarla ve Home/End ile gezilir; her sekme kendi panelini denetler', async () => {
    const { user, run } = await startRun('SELECT 1;\nSELECT 2;\nSELECT 3');
    run.emit(
      { type: 'done', i: 0, rowCount: 1, ms: 1, komut: 'SELECT', onizleme: page('bir') },
      { type: 'done', i: 1, rowCount: 1, ms: 1, komut: 'SELECT', onizleme: page('iki') },
      { type: 'done', i: 2, rowCount: 1, ms: 1, komut: 'SELECT', onizleme: page('üç') },
      { type: 'okumaAcik', kalanMs: DK },
    );
    const [first, second, third, log] = stripTabs() as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
    expect(log).toHaveTextContent('Log');
    expect(third).toHaveAttribute('tabindex', '0');
    expect(first).toHaveAttribute('tabindex', '-1');
    const panel = document.getElementById(third.getAttribute('aria-controls')!);
    expect(panel).toHaveAttribute('role', 'tabpanel');
    expect(panel).toHaveAccessibleName('SELECT · satır 3');

    third.focus();
    await user.keyboard('{ArrowRight}');
    expect(log).toHaveFocus();
    expect(cards()).toHaveLength(3);
    await user.keyboard('{ArrowRight}');
    expect(first).toHaveFocus();
    expect(first).toHaveAttribute('aria-selected', 'true');
    expect(within(results()).getByRole('grid')).toHaveTextContent('bir');
    await user.keyboard('{End}');
    expect(log).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(third).toHaveFocus();
    await user.keyboard('{Home}');
    expect(first).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(second).toHaveFocus();
    expect(within(results()).getByRole('grid')).toHaveTextContent('iki');
  });

  it('yeniden çalıştırınca eski sonuç sekmeleri silinir', async () => {
    const { user, fake } = await startRun('SELECT 1;\nSELECT 2');
    fake.last().emit(
      { type: 'done', i: 0, rowCount: 1, ms: 1, komut: 'SELECT', onizleme: page('eski 1') },
      { type: 'done', i: 1, rowCount: 1, ms: 1, komut: 'SELECT', onizleme: page('eski 2') },
      { type: 'okumaAcik', kalanMs: DK },
    );
    expect(resultTabs()).toHaveLength(2);
    await user.click(runButton());
    expect(resultTabs()).toEqual([]);
    expect(screen.queryByText('eski 1')).not.toBeInTheDocument();
    fake.last().emit({ type: 'done', i: 0, rowCount: 1, ms: 1, komut: 'SELECT', onizleme: page('yeni') }, { type: 'okumaAcik', kalanMs: DK });
    expect(resultTabs()).toHaveLength(1);
    expect(within(results()).getByRole('grid')).toHaveTextContent('yeni');
  });

  it('sonuç grid’inde Ctrl+C seçili hücreyi panoya kopyalar', async () => {
    const { user, run } = await startRun('SELECT 1');
    run.emit({ type: 'done', i: 0, rowCount: 1, ms: 1, komut: 'SELECT', onizleme: page('panoya') }, { type: 'okumaAcik', kalanMs: DK });
    await user.click(within(results()).getByRole('gridcell'));
    await user.keyboard('{Control>}c{/Control}');
    expect(await navigator.clipboard.readText()).toBe('panoya');
  });

  it('sonuç grid’inde "INSERT olarak kopyala" sonucun kolon tipleriyle yer tutucu tabloya yazar', async () => {
    const { user, run } = await startRun('SELECT 1');
    run.emit({ type: 'done', i: 0, rowCount: 1, ms: 1, komut: 'SELECT', onizleme: { kolonlar: ['a'], tipler: [25], satirlar: [["it's"]], dahaVar: false } }, { type: 'okumaAcik', kalanMs: DK });
    fireEvent.contextMenu(within(results()).getByRole('gridcell'));
    await user.click(screen.getByRole('menuitem', { name: 'Kopyala' }));
    await user.click(screen.getByRole('menuitem', { name: 'INSERT' }));
    expect(await navigator.clipboard.readText()).toBe(`INSERT INTO "tablo" ("a") VALUES ('it''s'::text);`);
  });
});

describe('Script ekranı: daha fazla satır', () => {
  const rows = (from: number, n: number) => Array.from({ length: n }, (_, k) => [String(from + k)]);
  const first: ServerEvent = { type: 'done', i: 0, rowCount: null, ms: 1, komut: 'SELECT', onizleme: { kolonlar: ['g'], tipler: [23], satirlar: rows(1, 500), dahaVar: true } };
  const okuma: ServerEvent = { type: 'okumaAcik', kalanMs: 30 * DK };
  const grid = () => within(results()).getByRole('grid');
  const moreRequests = (run: { istekler: { type: string }[] }) => run.istekler.filter((m) => m.type === 'dahaFazla');
  /**
   * Grid'i yüklü `loaded` satırın sonuna kaydırır (satır 24 px). Satırlar gelince konum yerinde
   * kalır, tarayıcıdaki gibi sona uzaklaşır.
   */
  function scrollToEnd(loaded = 500) {
    const scroller = grid();
    Object.defineProperty(scroller, 'scrollTop', { configurable: true, value: loaded * 24 });
    fireEvent.scroll(scroller);
  }

  it('Okuma açıkken sona yaklaşınca bir kez daha fazla istenir; gelen satırlar eklenir', async () => {
    const { run } = await startRun('SELECT g FROM t');
    run.emit(first, okuma);
    expect(moreRequests(run)).toEqual([]);
    scrollToEnd();
    scrollToEnd();
    expect(moreRequests(run)).toEqual([{ type: 'dahaFazla', i: 0 }]);
    expect(results()).toHaveTextContent('Satırlar yükleniyor…');

    run.emit({ type: 'satirlar', i: 0, satirlar: rows(501, 500), dahaVar: true });
    expect(results()).toHaveTextContent('ilk 1000 satır gösteriliyor');
    expect(results()).not.toHaveTextContent('Satırlar yükleniyor…');
    expect(moreRequests(run)).toHaveLength(1);
    scrollToEnd(1000);
    expect(moreRequests(run)).toHaveLength(2);

    run.emit({ type: 'satirlar', i: 0, satirlar: rows(1001, 3), dahaVar: false });
    expect(results()).toHaveTextContent('1003 satır');
    scrollToEnd(1003);
    expect(moreRequests(run)).toHaveLength(2);
  });

  it('script çalışırken istenmez', async () => {
    const { user, run } = await startRun('SELECT g FROM t;\nSELECT 2');
    run.emit(first);
    await user.click(resultTabs()[0]!);
    scrollToEnd();
    expect(moreRequests(run)).toEqual([]);
  });

  it('transaction kapanınca yüklenenler kalır, daha fazla kapanır ve sonuçta belirtilir', async () => {
    const { run } = await startRun('SELECT g FROM t');
    run.emit(first, okuma, { type: 'bitti', sonuc: 'okuma' });
    expect(results()).toHaveTextContent('Transaction kapandı; daha fazla satır çekilemez');
    expect(grid()).toHaveTextContent('1');
    scrollToEnd();
    expect(moreRequests(run)).toEqual([]);
  });

  it('karar beklenirken de istenir; sunucu reddederse neden sonuçta kalır ve yeniden istenmez', async () => {
    const { run } = await startRun('INSERT INTO t VALUES (1);\nSELECT g FROM t');
    run.emit({ ...first, i: 1 } as ServerEvent, { type: 'kararBekleniyor', commitEdilebilir: true, kalanMs: DK });
    scrollToEnd();
    expect(moreRequests(run)).toEqual([{ type: 'dahaFazla', i: 1 }]);
    run.emit({ type: 'uyari', tur: 'dahaFazla', i: 1, mesaj: 'Satırlar çekilemedi: division by zero' });
    expect(results()).toHaveTextContent('Satırlar çekilemedi: division by zero');
    scrollToEnd();
    expect(moreRequests(run)).toHaveLength(1);
  });

  it('sınıra ulaşınca sınır mesajı; daha fazla istenmez', async () => {
    const { run } = await startRun('SELECT g FROM t');
    run.emit(first, okuma);
    scrollToEnd();
    run.emit({ type: 'satirlar', i: 0, satirlar: rows(501, 500), dahaVar: true, sinir: true });
    expect(results()).toHaveTextContent('Sınıra ulaşıldı, filtrele');
    scrollToEnd(1000);
    expect(moreRequests(run)).toHaveLength(1);
  });
});

describe('Script ekranı: Sonuç alanı', () => {
  const page = (deger: string) => ({ kolonlar: ['a'], tipler: [25], satirlar: [[deger]], dahaVar: false });
  const selectDone = (i: number, deger: string): ServerEvent => ({ type: 'done', i, rowCount: 1, ms: 1, komut: 'SELECT', onizleme: page(deger) });
  const toggle = () => within(column()).getByRole('button', { name: /Sonuç alanını (daralt|aç)/ });

  it('sağ çalıştırma kolonu yok; Sonuç alanı editörün altında tek şerit', () => {
    setup();
    expect(screen.queryByRole('complementary', { name: 'Çalıştırma' })).not.toBeInTheDocument();
    expect(within(column()).getByRole('tablist')).toBeInTheDocument();
    expect(stripTabs().map((t) => t.textContent)).toEqual(['Log']);
  });

  it('çalışma bitince satır döndüren son ifadenin Sonuç sekmesi açılır; o zamana kadar Log', async () => {
    const { run } = await startRun('SELECT 1;\nINSERT INTO t VALUES (1);\nSELECT 2;\nUPDATE t SET a = 1');
    run.emit(selectDone(0, 'bir'), { type: 'done', i: 1, rowCount: 1, ms: 1, komut: 'INSERT' }, selectDone(2, 'iki'));
    expect(selectedTab()).toBe('Log');
    run.emit({ type: 'done', i: 3, rowCount: 1, ms: 1, komut: 'UPDATE' }, { type: 'kararBekleniyor', commitEdilebilir: true, kalanMs: DK });
    expect(selectedTab()).toBe('SELECT · satır 3');
    expect(within(results()).getByRole('grid')).toHaveTextContent('iki');
  });

  it('hatada Log açılır', async () => {
    const { run } = await startRun('SELECT 1;\nSELECT nope');
    run.emit(selectDone(0, 'bir'), { type: 'error', i: 1, ms: 1, sqlstate: '42703', mesaj: 'yok', satir: 1, sutun: 8, bas: 7, bit: 11 }, { type: 'kararBekleniyor', commitEdilebilir: false, kalanMs: DK });
    expect(selectedTab()).toBe('Log');
  });

  it('kullanıcı çalışma sürerken sekme seçtiyse bitişte zorla değiştirilmez', async () => {
    const { user, run } = await startRun('SELECT 1;\nSELECT 2');
    run.emit(selectDone(0, 'bir'));
    await user.click(within(column()).getByRole('tab', { name: 'Log' }));
    run.emit(selectDone(1, 'iki'), { type: 'kararBekleniyor', commitEdilebilir: true, kalanMs: DK });
    expect(selectedTab()).toBe('Log');
  });

  it('karar beklenirken Log’dan Sonuç sekmesine geçince karar kartı görünür kalır', async () => {
    const { user, run } = await startRun('INSERT INTO t VALUES (1);\nSELECT 1');
    run.emit({ type: 'done', i: 0, rowCount: 1, ms: 1, komut: 'INSERT' }, selectDone(1, 'bir'), { type: 'kararBekleniyor', commitEdilebilir: true, kalanMs: DK });
    await user.click(within(column()).getByRole('tab', { name: 'Log' }));
    expect(within(decision()).getByRole('button', { name: 'Commit' })).toBeVisible();
    await user.click(within(column()).getByRole('tab', { name: 'SELECT · satır 2' }));
    expect(within(decision()).getByRole('button', { name: 'Commit' })).toBeVisible();
  });

  it('daraltınca yalnızca şerit kalır, tek tıkla açılır; ikisi de tercihe yazılır', async () => {
    const { user, run, writePreferences } = await startRun('INSERT INTO t VALUES (1)');
    expect(cards()).toHaveLength(1);
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    await user.click(toggle());
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(cards()).toHaveLength(0);
    expect(stripTabs().map((t) => t.textContent)).toEqual(['Log']);
    expect(writePreferences).toHaveBeenLastCalledWith(expect.objectContaining({ sonucDaraltilmis: true }));
    await user.click(toggle());
    expect(cards()).toHaveLength(1);
    // Tercih en fazla saniyede bir yazılır: ikinci değişiklik aralık dolunca gider.
    await waitFor(() => expect(writePreferences).toHaveBeenLastCalledWith(expect.objectContaining({ sonucDaraltilmis: false })), { timeout: 2000 });
    void run;
  });

  it('daraltılmışken sonuç gelince ya da karar beklenince kendiliğinden açılır', async () => {
    const { user, run } = await startRun('SELECT 1;\nINSERT INTO t VALUES (1)');
    await user.click(toggle());
    run.emit(selectDone(0, 'bir'));
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    await user.click(toggle());
    run.emit({ type: 'done', i: 1, rowCount: 1, ms: 1, komut: 'INSERT' });
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    run.emit({ type: 'kararBekleniyor', commitEdilebilir: true, kalanMs: DK });
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
  });

  it('bölücü klavyeyle oynatılınca editör/sonuç oranı tercihe yazılır', async () => {
    const { user, writePreferences } = setup();
    const divider = screen.getByRole('separator', { name: 'Editör ile Sonuç alanı arası' });
    expect(divider).toHaveAttribute('aria-orientation', 'horizontal');
    divider.focus();
    await user.keyboard('{ArrowUp}');
    // Sonuç alanı büyür: oran 0.4'ten artar.
    expect(writePreferences).toHaveBeenCalledTimes(1);
    expect(writePreferences.mock.calls[0]![0].sonucOrani).toBeGreaterThan(0.4);
    // Ok tuşu basılı tutulunca her tekrar bir PUT olmaz: aralık dolunca son oran tek seferde yazılır.
    await user.keyboard('{ArrowUp>4/}');
    expect(writePreferences).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(writePreferences).toHaveBeenCalledTimes(2), { timeout: 2000 });
    expect(writePreferences.mock.calls[1]![0].sonucOrani).toBeGreaterThan(writePreferences.mock.calls[0]![0].sonucOrani);
  });
});
