import { describe, expect, it } from 'vitest';
import {
  compactRowCount,
  folderSearchNodes,
  functionCopyName,
  objectLabel,
  schemaFolders,
  searchTree,
  type FolderKeys,
  type SchemaFolder,
  type SchemaObject,
  type SearchNode,
} from './gezgin';
import type { Catalog, CatalogFunction, CatalogRelation, CatalogSequence, FunctionKind, RelationKind } from './katalog';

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
const catalogOf = (iliskiler: CatalogRelation[], extra: Pick<Partial<Catalog>, 'indexler' | 'triggerlar'> = {}): Catalog => ({
  defaultSchema: 'public',
  semalar: ['public', 'raporlar'],
  iliskiler,
  tipler: {},
  kullaniciTipleri: [],
  fonksiyonlar: [],
  fkler: [],
  sequenceler: [],
  indexler: [],
  triggerlar: [],
  ...extra,
});
const KEYS: FolderKeys = {
  folder: (f) => `klasor:${f.tur}`,
  object: (f, n) => `${f.tur}:${n.ad}`,
  childFolder: (f, n, c) => `${f.tur}:${n.ad}/${c.tur}`,
  child: (f, n, c, i) => `${f.tur}:${n.ad}/${c.tur}:${i.ad}`,
};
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
    const schemaNode = node('public', folderSearchNodes(schemaFolders(CATALOG, 'public'), 'public', KEYS));
    const r = searchTree([schemaNode], 'public.fatura')!;
    expect(sorted(r.gorunen)).toEqual(['klasor:sequenceler', 'public', 'sequenceler:fatura_no']);
    expect(sorted(r.acik)).toEqual(['klasor:sequenceler', 'public']);
    expect(searchTree([schemaNode], 'musteri.id')!.gorunen.size).toBe(0);
  });

  it('Sequence’ler klasörü Fonksiyonlar ve Prosedürlerden sonra gelir', () => {
    const withFunctions: Catalog = { ...CATALOG, fonksiyonlar: [fn('public', 'arsivle', 'p'), fn('public', 'topla', 'f')] };
    expect(schemaFolders(withFunctions, 'public').map((f) => f.tur)).toEqual(['tablolar', 'fonksiyonlar', 'prosedurler', 'sequenceler']);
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
    expect(folders[1]!.nesneler.map((n) => [objectLabel(n), 'isaret' in n ? n.isaret : undefined])).toEqual([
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
    const labelKeys: FolderKeys = { ...KEYS, object: (f, n) => `${f.tur}:${objectLabel(n)}` };
    const schemaNode = node('public', folderSearchNodes(schemaFolders(CATALOG, 'public'), 'public', labelKeys));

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

describe('schemaFolders: tablonun altı (Index’ler, Trigger’lar)', () => {
  const idx = (iliski: string, ad: string, kisit: 'pk' | 'unique' | null = null) => ({ sema: 'public', iliski, ad, kisit });
  const trg = (iliski: string, ad: string, sema = 'public') => ({ sema, iliski, ad });
  const CATALOG = catalogOf(
    [
      rel('public', 'aylik_ozet', 'm'),
      rel('public', 'bos_tablo', 'r'),
      rel('public', 'musteri', 'r'),
      rel('public', 'musteri_gorunumu', 'v'),
      rel('public', 'sade_gorunum', 'v'),
      rel('raporlar', 'musteri', 'r'),
    ],
    {
      indexler: [
        idx('aylik_ozet', 'aylik_ozet_ay'),
        idx('musteri', 'musteri_ad'),
        idx('musteri', 'musteri_eposta_key', 'unique'),
        idx('musteri', 'musteri_pkey', 'pk'),
      ],
      triggerlar: [trg('musteri', 'denetim'), trg('musteri_gorunumu', 'gorunume_yaz'), trg('musteri', 'baska_semada', 'raporlar')],
    },
  );
  const object = (folders: SchemaFolder[], ad: string): SchemaObject => folders.flatMap((f) => f.nesneler).find((n) => n.ad === ad)!;
  /** Nesnenin çocuk klasörlerinin özeti: `başlık sayı: ad[işaret], …`; genişletilemeyende `null`. */
  const children = (ad: string, schema = 'public') => {
    const o = object(schemaFolders(CATALOG, schema), ad);
    return (
      ('iliski' in o ? o.cocuklar : undefined)?.map((c) => `${c.baslik} ${c.sayi}: ${c.nesneler.map((n) => n.ad + (n.isaret ? `[${n.isaret}]` : '')).join(', ')}`) ??
      null
    );
  };

  it('tablonun altında Index’ler (PK/unique işaretli) ve Trigger’lar, adlarıyla sıralı', () => {
    expect(children('musteri')).toEqual(["Index'ler 3: musteri_ad, musteri_eposta_key[unique], musteri_pkey[pk]", "Trigger'lar 1: denetim"]);
    expect(children('musteri', 'raporlar')).toEqual(["Trigger'lar 1: baska_semada"]);
  });

  it('materialized view’ın altında Index’ler; boş klasör gizlenir', () => {
    expect(children('aylik_ozet')).toEqual(["Index'ler 1: aylik_ozet_ay"]);
  });

  it('index’i ve trigger’ı olmayan tablo genişletilebilir ama klasörü yoktur', () => {
    expect(children('bos_tablo')).toEqual([]);
  });

  it('view yalnızca trigger’ı varsa genişletilebilir; altında yalnızca Trigger’lar', () => {
    expect(children('musteri_gorunumu')).toEqual(["Trigger'lar 1: gorunume_yaz"]);
    expect(children('sade_gorunum')).toBeNull();
  });

  it('arama index ve trigger adlarını bulur; eşleşmenin klasörü, tablosu ve şeması açılır', () => {
    const schemaNode = node('public', folderSearchNodes(schemaFolders(CATALOG, 'public'), 'public', KEYS));
    const r = searchTree([schemaNode], 'eposta')!;
    expect(sorted(r.gorunen)).toEqual(['klasor:tablolar', 'public', 'tablolar:musteri', 'tablolar:musteri/indexler', 'tablolar:musteri/indexler:musteri_eposta_key']);
    expect(sorted(r.acik)).toEqual(['klasor:tablolar', 'public', 'tablolar:musteri', 'tablolar:musteri/indexler']);
    expect(searchTree([schemaNode], 'gorunume_yaz')!.acik.has('gorunumler:musteri_gorunumu/triggerlar')).toBe(true);
    expect(searchTree([schemaNode], 'public.denetim')!.gorunen.has('tablolar:musteri/triggerlar:denetim')).toBe(true);
    // Klasör başlığı aranmaz.
    expect(searchTree([schemaNode], "Index'ler")!.gorunen.size).toBe(0);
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
