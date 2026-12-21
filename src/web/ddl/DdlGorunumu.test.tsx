import { EditorView } from '@codemirror/view';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { CatalogFunction, FunctionKind, RelationKind } from '../../core/katalog';
import { ApiError } from '../api/client';
import { App } from '../App';
import { editorScript, tabTitle } from '../test/eylemler';
import { connection, createFakeConnections, emptyCatalog, renderWithApi, type FakeConnections } from '../test/sahte-api';

const nav = () => screen.getByRole('navigation', { name: 'Bağlantılar' });
const panel = () => screen.getByRole('region', { name: / veritabanları$/ });
const tabs = () => within(screen.getByRole('tablist', { name: 'Konsol sekmeleri' })).getAllByRole('tab');
const activeTab = () => tabs().find((t) => t.getAttribute('aria-selected') === 'true')!;

const VIEW_DDL = "CREATE OR REPLACE VIEW public.musteri_ozet AS\n SELECT id\n   FROM public.musteri;\n\nCOMMENT ON VIEW public.musteri_ozet IS 'Özet';\n";

function withCatalog(): FakeConnections {
  const fake = createFakeConnections([
    connection({ envTag: 'prod', color: '#c62828', databaseSelection: [{ database: 'app', schemas: null }] }),
    connection({ id: 'b2', name: 'Analiz', databaseSelection: [{ database: 'postgres', schemas: null }] }),
  ]);
  fake.servers.set('b1', { databases: { app: ['public'] } });
  const rel = (ad: string, tur: RelationKind) => ({ sema: 'public', ad, tur, kolonlar: [], pk: [], reltuples: -1 });
  fake.catalogs.set('b1/app', emptyCatalog({ iliskiler: [rel('musteri', 'r'), rel('musteri_ozet', 'v'), rel('aylik', 'm')] }));
  fake.ddl = async (_hedef, istek) => (istek.ad === 'musteri_ozet' ? VIEW_DDL : istek.ad === 'aylik' ? 'CREATE MATERIALIZED VIEW public.aylik AS\n SELECT 1;\n' : undefined);
  return fake;
}

function setup(fake = withCatalog()) {
  const user = userEvent.setup();
  renderWithApi(<App />, fake.api);
  return { user, fake };
}

/** Bağlanır, `app` › `public`'i ve verilen klasörü açar; klasördeki nesne satırını döndürür. */
async function objectRow(user: ReturnType<typeof userEvent.setup>, folder: RegExp, name: string) {
  await user.click(await within(nav()).findByRole('button', { name: /Yerel/ }));
  await user.click(within(panel()).getByRole('button', { name: 'Bağlan ve tüm veritabanlarını listele' }));
  await user.click(await within(panel()).findByRole('button', { name: 'app şemaları' }));
  await user.click(await within(panel()).findByRole('button', { name: 'public' }));
  await user.click(await within(panel()).findByRole('button', { name: folder }));
  return within(panel()).getByRole('button', { name });
}

async function openDdl(user: ReturnType<typeof userEvent.setup>, row: HTMLElement) {
  await user.pointer({ keys: '[MouseRight]', target: row });
  await user.click(screen.getByRole('menuitem', { name: "DDL'i göster" }));
  return screen.getByRole('dialog', { name: /DDL/ });
}

const editorText = (dialog: HTMLElement) => {
  const content = dialog.querySelector<HTMLElement>('.cm-content');
  return content ? EditorView.findFromDOM(content)!.state.doc.toString() : null;
};

describe('DDL görünümü', () => {
  it('view menüsünde "DDL\'i göster": başlıkta tür, şema.ad, hedef ve ortam rozeti; salt okunur editörde metin', async () => {
    const { user, fake } = setup();
    const row = await objectRow(user, /^Görünümler /, 'musteri_ozet');
    const dialog = await openDdl(user, row);
    expect(dialog).toHaveAccessibleName("Görünüm public.musteri_ozet DDL'i");
    const heading = within(dialog).getByRole('heading', { level: 2 });
    expect(heading).toHaveTextContent('Görünüm public.musteri_ozet');
    expect(heading).toHaveTextContent('Yerel / app');
    expect(within(heading).getByText('prod')).toBeInTheDocument();
    await waitFor(() => expect(editorText(dialog)).toBe(VIEW_DDL));
    expect(within(dialog).getByRole('textbox', { name: "public.musteri_ozet DDL metni" })).toHaveAttribute('aria-readonly', 'true');
    expect(fake.ddlRequests).toEqual([{ hedef: 'b1/app', tur: 'gorunum', sema: 'public', ad: 'musteri_ozet' }]);
  });

  it('materialized view menüsünden matview türüyle istenir', async () => {
    const { user, fake } = setup();
    const row = await objectRow(user, /^Materialized view/, 'aylik');
    const dialog = await openDdl(user, row);
    expect(dialog).toHaveAccessibleName("Materialized view public.aylik DDL'i");
    expect(fake.ddlRequests.at(-1)).toMatchObject({ tur: 'matview', ad: 'aylik' });
  });

  it('tablo menüsü: "Aç", "Yeni konsolda SELECT" kalır, "DDL\'i göster" tablo türüyle ister; tıklama Tablo sekmesini açar', async () => {
    const fake = withCatalog();
    const rel = (ad: string, tur: RelationKind) => ({ sema: 'public', ad, tur, kolonlar: [], pk: [], reltuples: -1 });
    fake.catalogs.set('b1/app', emptyCatalog({ iliskiler: [rel('musteri', 'r'), rel('satis', 'p'), rel('uzak', 'f')] }));
    fake.ddl = async (_hedef, istek) => `CREATE TABLE public.${istek.ad} ();\n`;
    const { user } = setup(fake);
    const row = await objectRow(user, /^Tablolar /, 'musteri');
    await user.pointer({ keys: '[MouseRight]', target: row });
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Aç', 'Yeni konsolda SELECT', "DDL'i göster", 'Adı kopyala']);
    await user.click(screen.getByRole('menuitem', { name: "DDL'i göster" }));
    const dialog = screen.getByRole('dialog', { name: /DDL/ });
    expect(dialog).toHaveAccessibleName("Tablo public.musteri DDL'i");
    await waitFor(() => expect(editorText(dialog)).toBe('CREATE TABLE public.musteri ();\n'));
    await user.keyboard('{Escape}');
    for (const name of ['satis bölümlü', 'uzak foreign']) {
      await openDdl(user, within(panel()).getByRole('button', { name }));
      await user.keyboard('{Escape}');
    }
    expect(fake.ddlRequests).toEqual(['musteri', 'satis', 'uzak'].map((ad) => ({ hedef: 'b1/app', tur: 'tablo', sema: 'public', ad })));
    await user.click(within(panel()).getByRole('button', { name: 'musteri' }));
    expect(await screen.findByRole('region', { name: 'public.musteri tablosu' })).toBeInTheDocument();
  });

  it('okunurken yükleniyor; Postgres hatası pencerede görünür', async () => {
    const fake = withCatalog();
    let fail: (err: unknown) => void = () => {};
    fake.ddl = () => new Promise((_, reject) => (fail = reject));
    const { user } = setup(fake);
    const dialog = await openDdl(user, await objectRow(user, /^Görünümler /, 'musteri_ozet'));
    expect(within(dialog).getByText('DDL okunuyor…')).toBeInTheDocument();
    fail(new ApiError(502, { hata: 'DDL okunamadı: permission denied for schema public' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('permission denied for schema public');
  });

  it('"Kopyala" metni panoya yazar ve geri bildirim verir', async () => {
    const { user } = setup();
    const dialog = await openDdl(user, await objectRow(user, /^Görünümler /, 'musteri_ozet'));
    await waitFor(() => expect(editorText(dialog)).toBe(VIEW_DDL));
    await user.click(within(dialog).getByRole('button', { name: 'Kopyala' }));
    expect(await navigator.clipboard.readText()).toBe(VIEW_DDL);
    expect(await screen.findByText('DDL kopyalandı.')).toBeInTheDocument();
  });

  it('"Yeni konsolda aç" metni nesnenin hedefinde yeni konsolda açar; önceki sekmenin hedefi değişmez', async () => {
    const { user } = setup();
    const row = await objectRow(user, /^Görünümler /, 'musteri_ozet');
    const before = tabs();
    const beforeTitles = before.map(tabTitle);
    const dialog = await openDdl(user, row);
    await waitFor(() => expect(editorText(dialog)).toBe(VIEW_DDL));
    await user.click(within(dialog).getByRole('button', { name: 'Yeni konsolda aç' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(tabs()).toHaveLength(before.length + 1);
    expect(tabTitle(activeTab())).toBe('Yerel / app');
    expect(tabs().slice(0, before.length).map(tabTitle)).toEqual(beforeTitles);
    await waitFor(() => expect(editorScript()).toBe(VIEW_DDL));
  });

  it('nesne yoksa uyarı ve "Katalogu yenile"; yenileme isteği gider, pencere açık kalır', async () => {
    const fake = withCatalog();
    fake.ddl = async () => undefined;
    const { user } = setup(fake);
    const dialog = await openDdl(user, await objectRow(user, /^Görünümler /, 'musteri_ozet'));
    expect(await within(dialog).findByText('Bu nesne artık yok; katalog yenilenebilir.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Katalogu yenile' }));
    await waitFor(() => expect(fake.catalogRequests).toContain('yenile b1/app'));
    expect(screen.getByRole('dialog', { name: /DDL/ })).toBeInTheDocument();
    expect(await within(dialog).findByText('Bu nesne artık yok; katalog yenilenebilir.')).toBeInTheDocument();
  });

  it('Esc kapatır ve odağı gezgin satırına geri verir', async () => {
    const { user } = setup();
    const row = await objectRow(user, /^Görünümler /, 'musteri_ozet');
    await openDdl(user, row);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(row).toHaveFocus();
  });

  describe('fonksiyon, prosedür ve aggregate', () => {
    const fn = (ad: string, tur: FunctionKind, argumanlar: string, kimlikArgumanlari = argumanlar): CatalogFunction => ({
      sema: 'public',
      ad,
      tur,
      argumanlar,
      kimlikArgumanlari,
      donus: tur === 'p' ? '' : 'integer',
      kumeDondurur: false,
      aciklama: null,
    });

    function withFunctions() {
      const fake = withCatalog();
      fake.catalogs.get('b1/app')!.fonksiyonlar = [
        fn('topla', 'f', 'a integer, b integer DEFAULT 0', 'a integer, b integer'),
        fn('topla', 'f', 'a numeric, b numeric'),
        fn('medyan', 'a', 'numeric'),
        fn('sira', 'w', ''),
        fn('arsivle', 'p', 'IN gun integer'),
      ];
      fake.ddl = async (_hedef, istek) => `-- ${istek.tur} ${istek.ad}(${istek.argumanlar})\n`;
      return fake;
    }

    it('aşırı yüklemeye tıklamak DDL görünümünü açar; istek kimlik argümanlarıyla gider', async () => {
      const { user, fake } = setup(withFunctions());
      const row = await objectRow(user, /^Fonksiyonlar /, 'topla(a integer, b integer DEFAULT 0)');
      await user.click(row);
      const dialog = screen.getByRole('dialog', { name: /DDL/ });
      expect(dialog).toHaveAccessibleName("Fonksiyon public.topla(a integer, b integer) DDL'i");
      await waitFor(() => expect(editorText(dialog)).toBe('-- fonksiyon topla(a integer, b integer)\n'));
      expect(fake.ddlRequests).toEqual([{ hedef: 'b1/app', tur: 'fonksiyon', sema: 'public', ad: 'topla', argumanlar: 'a integer, b integer' }]);
      await user.keyboard('{Escape}');
      expect(row).toHaveFocus();
    });

    it('aggregate aggregate, window fonksiyon türüyle istenir', async () => {
      const { user, fake } = setup(withFunctions());
      await user.click(await objectRow(user, /^Fonksiyonlar /, 'medyan(numeric) aggregate'));
      expect(screen.getByRole('dialog', { name: /DDL/ })).toHaveAccessibleName("Aggregate public.medyan(numeric) DDL'i");
      await user.keyboard('{Escape}');
      await user.click(within(panel()).getByRole('button', { name: /^sira\(\)/ }));
      expect(fake.ddlRequests.map(({ tur, ad, argumanlar }) => ({ tur, ad, argumanlar }))).toEqual([
        { tur: 'aggregate', ad: 'medyan', argumanlar: 'numeric' },
        { tur: 'fonksiyon', ad: 'sira', argumanlar: '' },
      ]);
    });

    it('prosedür: tıklama ve menüde "DDL\'i göster"', async () => {
      const { user, fake } = setup(withFunctions());
      const row = await objectRow(user, /^Prosedürler /, 'arsivle(IN gun integer)');
      await user.click(row);
      expect(fake.ddlRequests.at(-1)).toEqual({ hedef: 'b1/app', tur: 'prosedur', sema: 'public', ad: 'arsivle', argumanlar: 'IN gun integer' });
      await user.keyboard('{Escape}');
      await user.pointer({ keys: '[MouseRight]', target: row });
      expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(["DDL'i göster", 'Adı kopyala']);
      const dialog = await openDdl(user, row);
      expect(dialog).toHaveAccessibleName("Prosedür public.arsivle(IN gun integer) DDL'i");
      expect(fake.ddlRequests).toHaveLength(2);
      await user.keyboard('{Escape}');
      expect(row).toHaveFocus();
    });
  });

  it('gezgin satırında Shift+F10 ve bağlam menüsü tuşu menüyü açar; menüden DDL açılıp Esc ile satıra dönülür', async () => {
    const { user } = setup();
    const row = await objectRow(user, /^Görünümler /, 'musteri_ozet');
    row.focus();
    await user.keyboard('{Shift>}{F10}{/Shift}');
    expect(screen.getByRole('menu', { name: 'public.musteri_ozet menüsü' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    row.focus();
    await user.keyboard('{ContextMenu}');
    await user.click(screen.getByRole('menuitem', { name: "DDL'i göster" }));
    expect(screen.getByRole('dialog', { name: /DDL/ })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(row).toHaveFocus();
  });
});
