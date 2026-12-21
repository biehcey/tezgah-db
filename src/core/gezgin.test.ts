import { describe, expect, it } from 'vitest';
import { compactRowCount, folderSearchNodes, functionCopyName, objectLabel, schemaFolders, searchTree, type SchemaFolder, type SchemaObject, type SearchNode } from './gezgin';
import type { Catalog, CatalogFunction, CatalogRelation, FunctionKind, RelationKind } from './katalog';

const node = (key: string, cocuklar: SearchNode[] = [], metinler = [key]): SearchNode => ({ key, metinler, cocuklar });

// klasör › bağlantı › veritabanı › şema › tablo
const TREE: SearchNode[] = [
  node('Altos', [
    node('odeme', [node('odeme-db', [node('public', [node('jira_ticket', [], ['jira_ticket', 'public.jira_ticket']), node('fatura')])])]),
    node('portal', []),
  ]),
  node('yerel', [node('postgres')]),
];

const sorted = (s: ReadonlySet<string>) => [...s].sort();

describe('searchTree: gezgin araması', () => {
  it('boş sorgu filtrelemez', () => {
    expect(searchTree(TREE, '  ')).toBeNull();
  });

  it('eşleşen tablo atalarıyla görünür ve ataları açılır; kardeşleri gizlenir', () => {
    const r = searchTree(TREE, 'JIRA')!;
    expect(sorted(r.gorunen)).toEqual(['Altos', 'jira_ticket', 'odeme', 'odeme-db', 'public']);
    expect(sorted(r.acik)).toEqual(['Altos', 'odeme', 'odeme-db', 'public']);
  });

  it('“şema.tablo” biçimi de eşleşir', () => {
    expect(searchTree(TREE, 'public.jira')!.gorunen.has('jira_ticket')).toBe(true);
  });

  it('adı eşleşen ve altında eşleşme olmayan düğüm kapalı kalır, altı süzülmeden görünür', () => {
    const r = searchTree(TREE, 'yer')!;
    expect(sorted(r.gorunen)).toEqual(['postgres', 'yerel']);
    expect(sorted(r.acik)).toEqual([]);
  });

  it('eşleşme yoksa hiçbir şey görünmez', () => {
    expect(sorted(searchTree(TREE, 'yok')!.gorunen)).toEqual([]);
  });
});

const rel = (sema: string, ad: string, tur: RelationKind): CatalogRelation => ({ sema, ad, tur, kolonlar: [], pk: [], reltuples: -1 });
const catalogOf = (iliskiler: CatalogRelation[]): Catalog => ({
  defaultSchema: 'public',
  semalar: ['public', 'raporlar'],
  iliskiler,
  tipler: {},
  kullaniciTipleri: [],
  fonksiyonlar: [],
  fkler: [],
});
/** Klasörlerin özeti: `başlık sayı: ad[işaret], …`. */
const outline = (folders: SchemaFolder[]) =>
  folders.map((f) => `${f.baslik} ${f.sayi}: ${f.nesneler.map((n) => n.ad + (n.isaret ? `[${n.isaret}]` : '')).join(', ')}`);

describe('schemaFolders: şemanın klasör ağacı', () => {
  const CATALOG = catalogOf([
    rel('public', 'aylik_ozet', 'm'),
    rel('public', 'musteri', 'r'),
    rel('public', 'musteri_gorunumu', 'v'),
    rel('public', 'olay', 'p'),
    rel('public', 'olay_2026', 'r'),
    rel('public', 'uzak_kayit', 'f'),
    rel('raporlar', 'aylik', 'r'),
  ]);

  it('ilişkiler türlerine göre klasörlenir: Tablolar, Görünümler, Materialized view’lar; sayılı, adlarıyla sıralı', () => {
    expect(outline(schemaFolders(CATALOG, 'public'))).toEqual([
      'Tablolar 4: musteri, olay[bolumlu], olay_2026, uzak_kayit[foreign]',
      'Görünümler 1: musteri_gorunumu',
      "Materialized view'lar 1: aylik_ozet",
    ]);
  });

  it('klasör türü ve nesnenin ilişkisi taşınır', () => {
    const [tablolar] = schemaFolders(CATALOG, 'raporlar');
    expect(tablolar!.tur).toBe('tablolar');
    expect(tablolar!.nesneler[0]).toMatchObject({ iliski: CATALOG.iliskiler[6] });
  });

  it('boş klasör gizlenir; nesnesi olmayan şemada klasör yok', () => {
    expect(outline(schemaFolders(CATALOG, 'raporlar'))).toEqual(['Tablolar 1: aylik']);
    expect(schemaFolders(CATALOG, 'bos')).toEqual([]);
  });

  describe('folderSearchNodes: klasör ağacının arama düğümleri', () => {
    const KEYS = { folder: (f: SchemaFolder) => `klasor:${f.tur}`, object: (f: SchemaFolder, n: SchemaObject) => `${f.tur}:${n.ad}` };
    const schemaNode = node('public', folderSearchNodes(schemaFolders(CATALOG, 'public'), 'public', KEYS));

    it('eşleşen nesnenin klasörü ve şeması açılır; başka klasörler gizlenir', () => {
      const r = searchTree([schemaNode], 'gorunum')!;
      expect(sorted(r.gorunen)).toEqual(['gorunumler:musteri_gorunumu', 'klasor:gorunumler', 'public']);
      expect(sorted(r.acik)).toEqual(['klasor:gorunumler', 'public']);
    });

    it('“şema.ad” biçimi eşleşir; klasör başlığı eşleşmez', () => {
      expect(searchTree([schemaNode], 'public.aylik')!.gorunen.has('matviewler:aylik_ozet')).toBe(true);
      expect(searchTree([schemaNode], 'Tablolar')!.gorunen.size).toBe(0);
    });
  });
});

const fn = (sema: string, ad: string, tur: FunctionKind, argumanlar = '', kimlikArgumanlari = argumanlar): CatalogFunction => ({
  sema,
  ad,
  tur,
  argumanlar,
  kimlikArgumanlari,
  donus: tur === 'p' ? '' : 'integer',
  kumeDondurur: false,
  aciklama: null,
});

describe('schemaFolders: Fonksiyonlar ve Prosedürler', () => {
  const CATALOG: Catalog = {
    ...catalogOf([rel('public', 'musteri', 'r')]),
    // buildCatalog sırası: şema, ad; aşırı yüklemeler okunduğu sırada.
    fonksiyonlar: [
      fn('pg_catalog', 'lower', 'f', 'text'),
      fn('public', 'arsivle', 'p', 'gun integer DEFAULT 30', 'gun integer'),
      fn('public', 'medyan', 'a', 'numeric'),
      fn('public', 'sira_no', 'w', ''),
      fn('public', 'topla', 'f', 'a integer, b integer'),
      fn('public', 'topla', 'f', "a numeric, b numeric DEFAULT '0'::numeric", 'a numeric, b numeric'),
      fn('raporlar', 'ozet', 'f', ''),
    ],
  };

  it('fonksiyonlar (f, a, w) ve prosedürler (p) ilişkilerden sonra ayrı klasörlerde; aşırı yükleme başına ad(argümanlar) etiketli düğüm', () => {
    const folders = schemaFolders(CATALOG, 'public');
    expect(folders.map((f) => `${f.tur} ${f.baslik} ${f.sayi}`)).toEqual(['tablolar Tablolar 1', 'fonksiyonlar Fonksiyonlar 4', 'prosedurler Prosedürler 1']);
    expect(folders[1]!.nesneler.map((n) => [objectLabel(n), n.isaret])).toEqual([
      ['medyan(numeric)', 'aggregate'],
      ['sira_no()', 'window'],
      ['topla(a integer, b integer)', null],
      ["topla(a numeric, b numeric DEFAULT '0'::numeric)", null],
    ]);
    expect(folders[2]!.nesneler.map(objectLabel)).toEqual(['arsivle(gun integer DEFAULT 30)']);
  });

  it('düğüm kendi aşırı yüklemesini taşır; ilişki düğümünün etiketi adıdır', () => {
    const [tablolar, fonksiyonlar] = schemaFolders(CATALOG, 'public');
    const topla = fonksiyonlar!.nesneler[3]!;
    expect('fonksiyon' in topla && topla.fonksiyon).toBe(CATALOG.fonksiyonlar[5]);
    expect(topla.ad).toBe('topla');
    expect(objectLabel(tablolar!.nesneler[0]!)).toBe('musteri');
  });

  it('pg_catalog’un fonksiyonları gezginde görünmez', () => {
    expect(schemaFolders(CATALOG, 'pg_catalog')).toEqual([]);
  });

  it('yalnızca fonksiyonu olan şemada yalnızca Fonksiyonlar klasörü var', () => {
    expect(schemaFolders(CATALOG, 'raporlar').map((f) => f.baslik)).toEqual(['Fonksiyonlar']);
  });

  describe('arama', () => {
    const KEYS = { folder: (f: SchemaFolder) => `klasor:${f.tur}`, object: (f: SchemaFolder, n: SchemaObject) => `${f.tur}:${objectLabel(n)}` };
    const schemaNode = node('public', folderSearchNodes(schemaFolders(CATALOG, 'public'), 'public', KEYS));

    it('fonksiyon adıyla ve şema.ad ile bulunur; bütün aşırı yüklemeleri görünür', () => {
      const r = searchTree([schemaNode], 'public.topla')!;
      expect(sorted(r.gorunen)).toEqual(['fonksiyonlar:topla(a integer, b integer)', "fonksiyonlar:topla(a numeric, b numeric DEFAULT '0'::numeric)", 'klasor:fonksiyonlar', 'public']);
    });

    it('argüman adlarında ve tiplerinde eşleşmez', () => {
      expect(searchTree([schemaNode], 'numeric')!.gorunen.size).toBe(0);
      expect(searchTree([schemaNode], 'gun')!.gorunen.size).toBe(0);
    });
  });
});

describe('functionCopyName: fonksiyonun "Adı kopyala" metni', () => {
  it('şema.ad(kimlik argümanları); tırnak gerektiren ad tırnaklanır', () => {
    expect(functionCopyName(fn('public', 'topla', 'f', "a integer, b text DEFAULT ''::text", 'a integer, b text'))).toBe('public.topla(a integer, b text)');
    expect(functionCopyName(fn('Rapor', 'Aylık Özet', 'p'))).toBe('"Rapor"."Aylık Özet"()');
  });
});

describe('compactRowCount: ağaçtaki tahmini satır sayısı', () => {
  it.each([
    [-1, ''],
    [0, '≈0'],
    [484.4, '≈484'],
    [999, '≈999'],
    [1500, '≈1,5k'],
    [12_345, '≈12k'],
    [999_499, '≈999k'],
    [2_340_000, '≈2,3M'],
    [45_000_000, '≈45M'],
  ])('%d → %s', (reltuples, expected) => {
    expect(compactRowCount(reltuples)).toBe(expected);
  });
});
