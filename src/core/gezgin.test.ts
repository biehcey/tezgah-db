import { describe, expect, it } from 'vitest';
import { compactRowCount, folderSearchNodes, schemaFolders, searchTree, type SchemaFolder, type SchemaObject, type SearchNode } from './gezgin';
import type { Catalog, CatalogRelation, CatalogSequence, RelationKind } from './katalog';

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
  sequenceler: [],
});
/** Klasörlerin özeti: `başlık sayı: ad[işaret], …`. */
const outline = (folders: SchemaFolder[]) =>
  folders.map((f) => `${f.baslik} ${f.sayi}: ${f.nesneler.map((n) => n.ad + ('isaret' in n && n.isaret ? `[${n.isaret}]` : '')).join(', ')}`);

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

describe("schemaFolders: Sequence'ler klasörü", () => {
  const seq = (sema: string, ad: string, sahip: CatalogSequence['sahip'] = null): CatalogSequence => ({ sema, ad, sahip });
  const CATALOG: Catalog = {
    ...catalogOf([rel('public', 'siparis', 'r')]),
    sequenceler: [
      seq('public', 'fatura_no'),
      seq('public', 'musteri_id_seq', { tablo: 'musteri', kolon: 'id', identity: true }),
      seq('public', 'siparis_id_seq', { tablo: 'siparis', kolon: 'id', identity: false }),
      seq('raporlar', 'rapor_no'),
    ],
  };

  it('şemanın bütün sequenceleri ilişki klasörlerinden sonra; kolona bağlı olanın sahip etiketi tablo.kolon', () => {
    const folders = schemaFolders(CATALOG, 'public');
    expect(outline(folders)).toEqual(['Tablolar 1: siparis', "Sequence'ler 3: fatura_no, musteri_id_seq, siparis_id_seq"]);
    const sequences = folders[1]!;
    expect(sequences.tur).toBe('sequenceler');
    expect(sequences.nesneler.map((n) => ('sahipEtiketi' in n ? n.sahipEtiketi : undefined))).toEqual([null, 'musteri.id', 'siparis.id']);
  });

  it('yalnızca sequence’i olan şemada tek klasör; sequence’siz şemada klasör yok', () => {
    expect(outline(schemaFolders(CATALOG, 'raporlar'))).toEqual(["Sequence'ler 1: rapor_no"]);
    expect(outline(schemaFolders({ ...CATALOG, sequenceler: [] }, 'public'))).toEqual(['Tablolar 1: siparis']);
  });

  it('arama sequence adını ve şema.ad’ını bulur, klasörünü açar; sahip etiketi aranmaz', () => {
    const KEYS = { folder: (f: SchemaFolder) => `klasor:${f.tur}`, object: (f: SchemaFolder, n: SchemaObject) => `${f.tur}:${n.ad}` };
    const schemaNode = node('public', folderSearchNodes(schemaFolders(CATALOG, 'public'), 'public', KEYS));
    const r = searchTree([schemaNode], 'public.fatura')!;
    expect(sorted(r.gorunen)).toEqual(['klasor:sequenceler', 'public', 'sequenceler:fatura_no']);
    expect(sorted(r.acik)).toEqual(['klasor:sequenceler', 'public']);
    expect(searchTree([schemaNode], 'musteri.id')!.gorunen.size).toBe(0);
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
