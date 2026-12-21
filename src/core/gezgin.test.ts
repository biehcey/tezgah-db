import { describe, expect, it } from 'vitest';
import { compactRowCount, folderSearchNodes, schemaFolders, searchTree, type SchemaFolder, type SchemaObject, type SearchNode } from './gezgin';
import type { Catalog, CatalogRelation, RelationKind } from './katalog';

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
    expect(tablolar!.nesneler[0]!.iliski).toBe(CATALOG.iliskiler[6]);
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
