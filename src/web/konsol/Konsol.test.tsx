import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { TABS_VERSION, type SavedTabs } from '../../core/konsol-sekmeleri';
import { App } from '../App';
import { editorScript, selectedDatabases, setEditorScript, tabTitle } from '../test/eylemler';
import { connection, createFakeConnections, createFakeScriptRuns, renderWithApi } from '../test/sahte-api';

const DK = 60_000;

const PROD = connection({ id: 'p1', name: 'Canlı', envTag: 'prod', color: '#dc2626', databaseSelection: [{ database: 'app', schemas: null }] });
const DEV = connection({ id: 'd1', name: 'Yerel', envTag: 'dev', color: '#16a34a', databaseSelection: [{ database: 'postgres', schemas: null }] });

const saved = (sekmeler: SavedTabs['sekmeler'], aktif: string | null = sekmeler[0]?.id ?? null): SavedTabs => ({
  version: TABS_VERSION,
  sekmeler,
  aktif,
});
const prodTab = (id: string, metin = '') => ({ id, tur: 'konsol' as const, hedef: { connectionId: 'p1', database: 'app', schema: null }, metin });
const devTab = (id: string, metin = '') => ({ id, tur: 'konsol' as const, hedef: { connectionId: 'd1', database: 'postgres', schema: null }, metin });

async function setup(tabs: SavedTabs = saved([])) {
  const user = userEvent.setup();
  const runs = createFakeScriptRuns();
  const fake = createFakeConnections([PROD, DEV]);
  fake.savedTabs = tabs;
  fake.api.runScript = runs.runScript;
  const view = renderWithApi(<App />, fake.api);
  await screen.findByText('Canlı', { selector: '.baglanti-adi' });
  // Sekmeler bağlantılarla birlikte gelir; CodeMirror görünümü bir effect'te kurulur.
  await waitFor(() => editorScript());
  return { user, runs, fake, view };
}

const strip = () => screen.getByRole('tablist', { name: 'Konsol sekmeleri' });
const tabs = () => within(strip()).getAllByRole('tab');
const tabNamed = (name: RegExp) => within(strip()).getByRole('tab', { name });
const header = () => screen.getByRole('region', { name: 'Hedef' });
const lockButton = () => screen.getByRole('button', { name: /Salt okunur|YAZMA AÇIK/ });
const runButton = () => screen.getByRole('button', { name: 'Çalıştır' });
const frame = (view: { container: HTMLElement }) => view.container.querySelector('.tezgah')!;

/** Paletten hedef seçer (ilk eşleşen hedef). */
async function pickTarget(user: ReturnType<typeof userEvent.setup>, query: string) {
  await user.keyboard('{Control>}k{/Control}');
  await user.keyboard(query);
  await user.keyboard('{Enter}');
}

describe('Konsol sekmeleri: açılış', () => {
  it('kayıtlı sekmeler sırasıyla geri gelir; aktif sekmenin metni ve hedefi görünür', async () => {
    await setup(saved([devTab('s1', 'SELECT 1'), prodTab('s2', 'SELECT 2')], 's2'));
    expect(tabs().map(tabTitle)).toEqual(['Yerel / postgres', 'Canlı / app']);
    expect(tabNamed(/Canlı/)).toHaveAttribute('aria-selected', 'true');
    expect(editorScript()).toBe('SELECT 2');
    expect(within(header()).getByRole('heading')).toHaveTextContent('Canlı / app');
  });

  it('geri gelen prod sekmesi her zaman 🔒 açılır ve hiçbir sunucuya istek gitmez', async () => {
    const { fake, runs } = await setup(saved([prodTab('s1', 'DELETE FROM t')]));
    expect(lockButton()).toHaveTextContent('Salt okunur');
    expect(fake.databaseRequests).toEqual([]);
    expect(runs.runs).toEqual([]);
  });

  it('silinmiş bağlantıya işaret eden sekme hedefsiz açılır, metni korunur', async () => {
    await setup(saved([{ id: 's1', tur: 'konsol', hedef: { connectionId: 'silindi', database: 'x', schema: null }, metin: 'SELECT 9' }]));
    expect(tabs().map(tabTitle)).toEqual(['Hedefsiz']);
    expect(within(header()).getByText('Hedef seçilmedi')).toBeInTheDocument();
    expect(editorScript()).toBe('SELECT 9');
  });

  it('kayıtlı sekme yoksa hedefsiz boş bir sekme açılır', async () => {
    await setup();
    expect(tabs().map(tabTitle)).toEqual(['Hedefsiz']);
    expect(editorScript()).toBe('');
  });
});

describe('Konsol sekmeleri: şerit', () => {
  it('sekme başlığında hedefin ortam rengi var; hedef başlığı ve prod çerçevesi aktif sekmeye göre değişir', async () => {
    const { user, view } = await setup(saved([devTab('s1'), prodTab('s2')], 's1'));
    expect(within(tabNamed(/Canlı/)).getByTestId('sekme-rengi')).toHaveStyle({ backgroundColor: '#dc2626' });
    expect(frame(view)).not.toHaveClass('prod-cerceve');
    expect(within(header()).getByRole('heading')).toHaveTextContent('Yerel / postgres');

    // prod hedefli sekme şeritte de ayrılır (üstte kırmızı çizgi), etkin olmasa da.
    expect(tabNamed(/Canlı/).closest('.konsol-sekmesi')).toHaveClass('prod');
    expect(tabNamed(/Yerel/).closest('.konsol-sekmesi')).not.toHaveClass('prod');

    await user.click(tabNamed(/Canlı/));
    expect(frame(view)).toHaveClass('prod-cerceve');
    expect(within(header()).getByRole('heading')).toHaveTextContent('Canlı / app');
    expect(header().closest('.konsol-cubugu')).toHaveClass('prod');
  });

  it('şerit tek sekme durağıdır: ←/→ ve Home/End sekme değiştirir, Delete odaktaki sekmeyi kapatır', async () => {
    const { user } = await setup(saved([devTab('s1', 'SELECT 1'), prodTab('s2', 'SELECT 2'), devTab('s3', 'SELECT 3')], 's1'));
    expect(tabs().map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    // Kapatma düğmeleri ayrı sekme durağı değil (klavyeyle Delete / Alt+W).
    expect(within(strip()).getAllByRole('button', { name: /sekmesini kapat/ }).every((b) => b.tabIndex === -1)).toBe(true);

    tabs()[0]!.focus();
    await user.keyboard('{ArrowRight}');
    expect(tabNamed(/Canlı/)).toHaveAttribute('aria-selected', 'true');
    expect(tabNamed(/Canlı/)).toHaveFocus();
    expect(editorScript()).toBe('SELECT 2');
    await user.keyboard('{End}');
    expect(tabs()[2]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowRight}');
    expect(tabs()[0]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Home}{ArrowLeft}');
    expect(tabs()[2]).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{Delete}');
    expect(tabs()).toHaveLength(2);
    expect(tabs().map(tabTitle)).toEqual(['Yerel / postgres', 'Canlı / app']);
  });

  it('prod sekmesinde yazma açılınca sekme de dolu kırmızı olur', async () => {
    const { user } = await setup(saved([prodTab('s1')]));
    const tab = () => tabNamed(/Canlı/).closest('.konsol-sekmesi');
    expect(tab()).not.toHaveClass('yazma-acik');
    await user.click(lockButton());
    expect(tab()).toHaveClass('yazma-acik');
  });

  it('prod konsolu açıkken yeni bağlantı formuna geçilince çerçeve kalkar; konsola dönülünce geri gelir', async () => {
    const { user, view } = await setup(saved([prodTab('s1')]));
    expect(frame(view)).toHaveClass('prod-cerceve');
    await user.click(screen.getByRole('button', { name: 'Yeni bağlantı' }));
    expect(frame(view)).not.toHaveClass('prod-cerceve');
    await user.click(screen.getByRole('button', { name: 'İptal' }));
    expect(frame(view)).toHaveClass('prod-cerceve');
  });

  it('prod konsolu açıkken içe aktarma açılınca çerçeve kalkar', async () => {
    const { user, view } = await setup(saved([prodTab('s1')]));
    await user.click(screen.getByRole('button', { name: 'İçe aktar' }));
    expect(frame(view)).not.toHaveClass('prod-cerceve');
  });

  it('yeni sekme aktif sekmenin hedefiyle, boş metinle açılır; kapatılınca komşusu aktif olur', async () => {
    const { user } = await setup(saved([devTab('s1', 'SELECT 1')]));
    await user.click(screen.getByRole('button', { name: 'Yeni sekme' }));
    expect(tabs()).toHaveLength(2);
    expect(tabs()[1]).toHaveAttribute('aria-selected', 'true');
    expect(tabs()[1]).toHaveTextContent('Yerel / postgres');
    expect(editorScript()).toBe('');

    setEditorScript('SELECT 2');
    await user.click(tabs()[0]!);
    expect(editorScript()).toBe('SELECT 1');
    await user.click(tabs()[1]!);
    expect(editorScript()).toBe('SELECT 2');

    await user.click(within(strip()).getAllByRole('button', { name: /sekmesini kapat/ })[1]!);
    expect(tabs()).toHaveLength(1);
    expect(editorScript()).toBe('SELECT 1');
  });

  it('son sekme kapanınca konsol boş kalır; paletten seçilen hedef yeni sekmede açılır', async () => {
    const { user } = await setup(saved([devTab('s1')]));
    await user.click(within(strip()).getByRole('button', { name: /sekmesini kapat/ }));
    expect(within(strip()).queryAllByRole('tab')).toHaveLength(0);
    expect(screen.queryByRole('region', { name: 'Script editörü' })).not.toBeInTheDocument();

    await pickTarget(user, 'Canlı');
    expect(tabs().map(tabTitle)).toEqual(['Canlı / app']);
  });
});

describe('Konsol sekmeleri: sağ tık menüsü ve kısayollar', () => {
  const three = () => saved([devTab('s1', 'SELECT 1'), prodTab('s2', 'SELECT 2'), devTab('s3', 'SELECT 3')], 's1');
  const menu = () => screen.getByRole('menu');
  const item = (name: string) => within(menu()).getByRole('menuitem', { name: new RegExp(`^${name}`) });

  it('sekmeye sağ tıklanınca kapatma menüsü açılır; uçtaki sekmede o yönü kapatan öğe pasif', async () => {
    await setup(three());
    fireEvent.contextMenu(tabs()[0]!);
    expect(within(menu()).getAllByRole('menuitem').map((m) => m.textContent)).toEqual([
      'KapatAlt+W',
      'Diğer sekmeleri kapat',
      'Tüm sekmeleri kapat',
      'Soldaki sekmeleri kapat',
      'Sağdaki sekmeleri kapat',
    ]);
    expect(item('Soldaki')).toBeDisabled();
    expect(item('Sağdaki')).toBeEnabled();
  });

  it('menü açıkken sekme kısayolları çalışmaz', async () => {
    const { user } = await setup(three());
    fireEvent.contextMenu(tabs()[2]!);
    await user.keyboard('{Alt>}w{/Alt}');
    await user.keyboard('{Alt>}{ArrowRight}{/Alt}');
    expect(tabs()).toHaveLength(3);
    expect(tabs()[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('“Diğer sekmeleri kapat” yalnızca sağ tıklanan sekmeyi bırakır ve onu aktif yapar', async () => {
    const { user } = await setup(three());
    fireEvent.contextMenu(tabs()[1]!);
    await user.click(item('Diğer sekmeleri kapat'));
    expect(tabs().map(tabTitle)).toEqual(['Canlı / app']);
    expect(editorScript()).toBe('SELECT 2');
  });

  it('“Sağdaki”, “Soldaki” ve “Tüm sekmeleri kapat”', async () => {
    const { user } = await setup(three());
    fireEvent.contextMenu(tabs()[1]!);
    await user.click(item('Sağdaki'));
    expect(tabs()).toHaveLength(2);
    fireEvent.contextMenu(tabs()[1]!);
    await user.click(item('Soldaki'));
    expect(tabs().map(tabTitle)).toEqual(['Canlı / app']);
    fireEvent.contextMenu(tabs()[0]!);
    await user.click(item('Tüm sekmeleri kapat'));
    expect(within(strip()).queryAllByRole('tab')).toHaveLength(0);
  });

  it('orta tık sekmeyi kapatır; Alt+tık × diğerlerini kapatır', async () => {
    const { user } = await setup(three());
    fireEvent(tabs()[2]!, new MouseEvent('auxclick', { bubbles: true, button: 1 }));
    expect(tabs()).toHaveLength(2);
    await user.keyboard('{Alt>}');
    await user.click(within(strip()).getAllByRole('button', { name: /sekmesini kapat/ })[1]!);
    await user.keyboard('{/Alt}');
    expect(tabs().map(tabTitle)).toEqual(['Canlı / app']);
  });

  it('Alt+→ / Alt+← editördeyken de sekme değiştirir (uçlarda sarar); Alt+W aktif sekmeyi kapatır', async () => {
    const { user } = await setup(three());
    await user.click(screen.getByRole('textbox', { name: /SQL/ }));
    await user.keyboard('{Alt>}{ArrowRight}{/Alt}');
    expect(tabs()[1]).toHaveAttribute('aria-selected', 'true');
    // Odak yeni sekmenin editörüne geçer: yazmaya devam edilir.
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: /SQL/ }));
    await user.keyboard('{Alt>}{ArrowLeft}{ArrowLeft}{/Alt}');
    expect(tabs()[2]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Alt>}w{/Alt}');
    expect(tabs()).toHaveLength(2);
    expect(tabs()[1]).toHaveAttribute('aria-selected', 'true');
  });
});

describe('Konsol sekmeleri: hedef', () => {
  it('paletten seçilen hedef yalnızca aktif sekmenin hedefi olur', async () => {
    const { user } = await setup(saved([devTab('s1'), devTab('s2')], 's2'));
    await pickTarget(user, 'Canlı');
    expect(tabs().map(tabTitle)).toEqual(['Yerel / postgres', 'Canlı / app']);
  });

  it('Veritabanı panelinden seçilen hedef aktif sekmenin hedefi olur', async () => {
    const { user } = await setup(saved([devTab('s1')]));
    const nav = screen.getByRole('navigation', { name: 'Bağlantılar' });
    await user.click(within(nav).getByRole('button', { name: /Canlı/ }));
    await user.click(within(selectedDatabases()).getByRole('button', { name: 'app' }));
    expect(tabs().map(tabTitle)).toEqual(['Canlı / app']);
  });

  it('karar bekleyen sekmede hedef değiştirilemez; başka sekmede değiştirilebilir', async () => {
    const { user, runs } = await setup(saved([devTab('s1', 'INSERT INTO t VALUES (1)'), devTab('s2')]));
    await user.click(runButton());
    runs.last().emit({ type: 'kararBekleniyor', commitEdilebilir: true, kalanMs: 30 * DK });
    await pickTarget(user, 'Canlı');
    expect(screen.getByRole('dialog')).toHaveTextContent(/Hedef değiştirilemez/);
    await user.keyboard('{Escape}');
    expect(tabs()[0]).toHaveTextContent('Yerel / postgres');

    await user.click(tabs()[1]!);
    await pickTarget(user, 'Canlı');
    expect(tabs()[1]).toHaveTextContent('Canlı / app');
  });

  it('çalıştırma şemayı değil bağlantı + veritabanını hedefler (search_path değişmez)', async () => {
    const { user, runs } = await setup(saved([{ ...devTab('s1', 'SELECT 1'), hedef: { connectionId: 'd1', database: 'postgres', schema: 'rapor' } }]));
    await user.click(runButton());
    expect(runs.last().target).toEqual({ connectionId: 'd1', database: 'postgres' });
    expect(runs.last().script).toBe('SELECT 1');
  });
});

describe('Konsol sekmeleri: çalıştırma oturumları', () => {
  it('iki sekme aynı anda farklı hedeflerde çalıştırabilir', async () => {
    const { user, runs } = await setup(saved([prodTab('s1', 'SELECT 1'), devTab('s2', 'INSERT INTO t VALUES (2)')]));
    await user.click(runButton());
    runs.last().emit({ type: 'kararBekleniyor', commitEdilebilir: true, kalanMs: 30 * DK });
    await user.click(tabs()[1]!);
    expect(runButton()).toBeEnabled();
    await user.click(runButton());

    expect(runs.runs.map((r) => [r.target.connectionId, r.script, r.closed])).toEqual([
      ['p1', 'SELECT 1', false],
      ['d1', 'INSERT INTO t VALUES (2)', false],
    ]);
    runs.runs[1]!.emit({ type: 'bitti', sonuc: 'commit' });
    await user.click(tabs()[0]!);
    expect(within(screen.getByRole('region', { name: 'Karar' })).getByRole('button', { name: 'Commit' })).toBeEnabled();
  });

  it('havuzDolu: mesaj o hedefte açık oturumu olan sekmelerden kurulur; sekme adına tıklanınca o sekmeye geçilir', async () => {
    const { user, runs } = await setup(
      saved([devTab('s1', 'SELECT 1'), prodTab('s2', 'SELECT 2'), devTab('s3', 'SELECT 3'), devTab('s4', 'SELECT 4'), devTab('s5', 'SELECT 5')]),
    );
    // Sekme 1 ve 3 aynı hedefte karar bekliyor; Sekme 2 başka hedefte; Sekme 4'ün çalıştırması bitti.
    for (const i of [0, 1, 2, 3]) {
      await user.click(tabs()[i]!);
      await user.click(runButton());
      runs.last().emit({ type: 'kararBekleniyor', commitEdilebilir: true, kalanMs: 30 * DK });
    }
    runs.last().emit({ type: 'bitti', sonuc: 'rollback' });

    await user.click(tabs()[4]!);
    await user.click(runButton());
    // Sunucu 5 sayar: kalan 3 oturum arayüzün bilmediği (ör. başka pencere) sekmelerde.
    runs.last().emit({ type: 'bitti', sonuc: 'hata', kod: 'havuzDolu', oturum: 5, mesaj: 'Bu hedefte 5 açık oturum var' });

    const card = screen.getByRole('region', { name: 'Karar' });
    expect(card).toHaveTextContent('Bu hedefte 5 açık oturum var: Sekme 1, Sekme 3');
    await user.click(within(card).getByRole('button', { name: 'Sekme 3' }));
    expect(tabs()[2]).toHaveAttribute('aria-selected', 'true');
  });

  it('havuzDolu: arayüzün bilmediği oturumlar varsa sunucunun mesajı gösterilir', async () => {
    const { user, runs } = await setup(saved([devTab('s1', 'SELECT 1')]));
    await user.click(runButton());
    runs.last().emit({ type: 'bitti', sonuc: 'hata', kod: 'havuzDolu', oturum: 5, mesaj: 'Bu hedefte 5 açık oturum var; birini bitirin.' });
    expect(screen.getByRole('region', { name: 'Karar' })).toHaveTextContent('Bu hedefte 5 açık oturum var; birini bitirin.');
  });

  it('karar bekleyen sekme kapatılınca çalıştırması kapanır (transaction geri alınır)', async () => {
    const { user, runs } = await setup(saved([devTab('s1', 'INSERT INTO t VALUES (1)'), devTab('s2')]));
    await user.click(runButton());
    runs.last().emit({ type: 'kararBekleniyor', commitEdilebilir: true, kalanMs: 30 * DK });
    await user.click(within(strip()).getAllByRole('button', { name: /sekmesini kapat/ })[0]!);
    expect(runs.last().closed).toBe(true);
    // Kapanan sekmenin hedef kilidi kalmaz.
    await pickTarget(user, 'Canlı');
    expect(tabs().map(tabTitle)).toEqual(['Canlı / app']);
  });
});

describe('Konsol sekmeleri: Yazma kilidi', () => {
  it('bir prod sekmesinde 🔓 başka prod sekmesini etkilemez', async () => {
    const { user, runs } = await setup(saved([prodTab('s1', 'SELECT 1'), prodTab('s2', 'SELECT 2')]));
    await user.click(lockButton());
    expect(lockButton()).toHaveTextContent('YAZMA AÇIK');
    await user.click(tabs()[1]!);
    expect(lockButton()).toHaveTextContent('Salt okunur');
    await user.click(runButton());
    expect(runs.last().yazmaModu).toBe(false);
    await user.click(tabs()[0]!);
    expect(lockButton()).toHaveTextContent('YAZMA AÇIK');
  });

  it('sekmenin hedefi değişince kilit kapanır', async () => {
    const { user } = await setup(saved([prodTab('s1')]));
    await user.click(lockButton());
    await pickTarget(user, 'Yerel');
    await pickTarget(user, 'Canlı');
    expect(lockButton()).toHaveTextContent('Salt okunur');
  });
});

describe('Konsol sekmeleri: kalıcılık', () => {
  it('değişiklikler gecikmeli olarak diske yazılır; Yazma kilidi yazılmaz', async () => {
    const { user, fake } = await setup(saved([prodTab('s1')]));
    await user.click(lockButton());
    setEditorScript('SELECT 42');
    await waitFor(() => expect(fake.tabWrites.at(-1)?.sekmeler[0]).toMatchObject({ metin: 'SELECT 42' }));
    expect(fake.tabWrites.at(-1)).toEqual(saved([prodTab('s1', 'SELECT 42')]));
    expect(JSON.stringify(fake.tabWrites)).not.toMatch(/yazma/i);
  });

  it('geri gelen sekmeler değişmedikçe yeniden yazılmaz', async () => {
    const { fake } = await setup(saved([prodTab('s1', 'SELECT 1')]));
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(fake.tabWrites).toEqual([]);
  });

  it('sekmeler okunamazsa uyarı gösterilir ve diske yazılmaz', async () => {
    const user = userEvent.setup();
    const fake = createFakeConnections([DEV]);
    fake.api.readTabs = () => Promise.reject(new Error('bozuk'));
    renderWithApi(<App />, fake.api);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Konsol sekmeleri okunamadı/);
    await screen.findByRole('tab', { name: 'Hedefsiz' });
    setEditorScript('SELECT 1');
    await user.click(screen.getByRole('button', { name: 'Yeni sekme' }));
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(fake.tabWrites).toEqual([]);
  });
});
