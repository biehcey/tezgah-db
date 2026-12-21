import { describe, expect, it } from 'vitest';
import { compactRowCount, folderSearchNodes, schemaFolders, searchTree, type FolderKeys, type SchemaFolder, type SchemaObject, type SearchNode } from './gezgin';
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
const catalogOf = (iliskiler: CatalogRelation[], extra: Pick<Partial<Catalog>, 'indexler' | 'triggerlar'> = {}): Catalog => ({
  defaultSchema: 'public',
  semalar: ['public', 'raporlar'],
  iliskiler,
  tipler: {},
  kullaniciTipleri: [],
  fonksiyonlar: [],
  fkler: [],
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
  const children = (ad: string, schema = 'public') =>
    object(schemaFolders(CATALOG, schema), ad).cocuklar?.map((c) => `${c.baslik} ${c.sayi}: ${c.nesneler.map((n) => n.ad + (n.isaret ? `[${n.isaret}]` : '')).join(', ')}`) ??
    null;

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
