/**
 * Kenar çubuğundaki gezgin ağacı (klasör › bağlantı › veritabanı › şema › tablo): tek arama
 * kutusunun neyi gösterip neyi açtığı, şemanın altındaki nesne klasörleri ve tablo satırındaki
 * tahmini satır sayısı.
 */
import {
  searchTables,
  type Catalog,
  type CatalogFunction,
  type CatalogRelation,
  type CatalogSequence,
  type FunctionKind,
  type IndexConstraint,
  type RelationKind,
} from './katalog';
import { identSql } from './tamamlama/adlar';

/** Aramaya giren düğüm: yalnızca bilinen (yüklenmiş) çocuklarıyla. Arama hiçbir şey yüklemez. */
export interface SearchNode {
  key: string;
  /** Sorgunun aranacağı metinler (ör. tabloda ad ve `şema.ad`). */
  metinler: readonly string[];
  cocuklar: readonly SearchNode[];
}

export interface TreeSearch {
  /** Görünen düğümler. */
  gorunen: ReadonlySet<string>;
  /** Altında eşleşme olduğu için açılan düğümler. */
  acik: ReadonlySet<string>;
}

/**
 * Büyük/küçük harf duyarsız alt dize araması; boş sorguda `null` (süzme yok). Eşleşen düğüm
 * atalarıyla görünür, atalar açılır. Altında eşleşme olmayan eşleşen düğüm kapalı kalır, altı
 * süzülmeden görünür (açılınca tamamı); altında eşleşme varsa yalnızca eşleşen yollar görünür.
 */
export function searchTree(nodes: readonly SearchNode[], query: string): TreeSearch | null {
  const q = query.trim().toLowerCase();
  if (q === '') return null;
  const gorunen = new Set<string>();
  const acik = new Set<string>();
  const showAll = (n: SearchNode) => {
    gorunen.add(n.key);
    n.cocuklar.forEach(showAll);
  };
  const visit = (n: SearchNode): boolean => {
    let below = false;
    for (const c of n.cocuklar) below = visit(c) || below;
    if (below) {
      gorunen.add(n.key);
      acik.add(n.key);
      return true;
    }
    if (n.metinler.some((m) => m.toLowerCase().includes(q))) {
      showAll(n);
      return true;
    }
    return false;
  };
  nodes.forEach(visit);
  return { gorunen, acik };
}

// --- Şema nesnelerinin klasörleri ---

/** Şemanın altındaki klasör türleri, gösterim sırasıyla. */
export type SchemaFolderKind = 'tablolar' | 'gorunumler' | 'matviewler' | 'fonksiyonlar' | 'prosedurler' | 'sequenceler';

/**
 * Sıradan olmayan nesnenin işareti: Tablolar klasöründe bölümlü (`p`) ya da foreign (`f`) tablo,
 * Fonksiyonlar klasöründe aggregate (`a`) ya da window (`w`) fonksiyonu.
 */
export type ObjectMark = 'bolumlu' | 'foreign' | 'aggregate' | 'window';

/**
 * Klasördeki bir Şema nesnesi; türü klasörün türünden ya da alanlarından (`'iliski' in n`,
 * `'fonksiyon' in n`, `'sequence' in n`) anlaşılır.
 */
export type SchemaObject = RelationObject | FunctionObject | SequenceObject;

/** İlişki klasörlerindeki (Tablolar, Görünümler, Materialized view'lar) Şema nesnesi. */
export interface RelationObject {
  ad: string;
  isaret: ObjectMark | null;
  iliski: CatalogRelation;
  /**
   * Genişletilebilen nesnenin çocuk klasörleri (boş klasör yok): tablo ve materialized view her
   * zaman genişletilebilir (klasörü olmasa da), view yalnızca trigger'ı varsa. Genişletilemeyende yok.
   */
  cocuklar?: SchemaChildFolder[];
}

/** Tablonun (view'ın, materialized view'ın) altındaki klasör türleri, gösterim sırasıyla. */
export type ChildFolderKind = 'indexler' | 'triggerlar';

/** Index'in ya da trigger'ın düğümü; index'te arkasındaki kısıt işareti (`pk` / `unique`). */
export interface SchemaChild {
  ad: string;
  isaret: IndexConstraint | null;
}

export interface SchemaChildFolder {
  tur: ChildFolderKind;
  baslik: string;
  sayi: number;
  /** Ada göre sıralı. */
  nesneler: SchemaChild[];
}

/** İlişkinin çocuk klasörleri; genişletilemeyen ilişkide (trigger'sız view) `undefined`. */
function childFolders(catalog: Catalog, r: CatalogRelation): SchemaChildFolder[] | undefined {
  const own = (x: { sema: string; iliski: string }) => x.sema === r.sema && x.iliski === r.ad;
  const indexes = catalog.indexler.filter(own).map((i) => ({ ad: i.ad, isaret: i.kisit }));
  const triggers = catalog.triggerlar.filter(own).map((t) => ({ ad: t.ad, isaret: null }));
  if (r.tur === 'v' && triggers.length === 0) return undefined;
  const folders: SchemaChildFolder[] = [];
  if (indexes.length > 0) folders.push({ tur: 'indexler', baslik: "Index'ler", sayi: indexes.length, nesneler: indexes });
  if (triggers.length > 0) folders.push({ tur: 'triggerlar', baslik: "Trigger'lar", sayi: triggers.length, nesneler: triggers });
  return folders;
}

/** Sequence'ler klasöründeki Şema nesnesi. */
export interface SequenceObject {
  ad: string;
  /** Bağlı olduğu kolon, `tablo.kolon`; bağlı değilse `null`. */
  sahipEtiketi: string | null;
  sequence: CatalogSequence;
}

/** Fonksiyon ya da prosedürün bir aşırı yüklemesi. */
export interface FunctionObject {
  /** Çıplak ad: arama yalnızca bununla (ve `şema.ad`) yapılır. */
  ad: string;
  /** Ağaçtaki etiket: `ad(argümanlar)`; aşırı yüklemeler bununla ayrılır. */
  etiket: string;
  isaret: ObjectMark | null;
  fonksiyon: CatalogFunction;
}

/** Düğümün ağaçtaki etiketi (fonksiyonda `ad(argümanlar)`, diğerlerinde ad); klasör içinde tekildir. */
export const objectLabel = (o: SchemaObject): string => ('etiket' in o ? o.etiket : o.ad);

/** Fonksiyonun "Adı kopyala" metni: `şema.ad(kimlik argümanları)`, adlar gerekiyorsa tırnaklı. */
export const functionCopyName = (f: CatalogFunction): string => `${identSql(f.sema)}.${identSql(f.ad)}(${f.kimlikArgumanlari})`;

export interface SchemaFolder {
  tur: SchemaFolderKind;
  baslik: string;
  sayi: number;
  /** Ada göre sıralı. */
  nesneler: SchemaObject[];
}

const RELATION_FOLDERS: readonly { tur: SchemaFolderKind; baslik: string; kinds: readonly RelationKind[] }[] = [
  { tur: 'tablolar', baslik: 'Tablolar', kinds: ['r', 'p', 'f'] },
  { tur: 'gorunumler', baslik: 'Görünümler', kinds: ['v'] },
  { tur: 'matviewler', baslik: "Materialized view'lar", kinds: ['m'] },
];

const MARKS: Partial<Record<RelationKind, ObjectMark>> = { p: 'bolumlu', f: 'foreign' };

const FUNCTION_FOLDERS: readonly { tur: SchemaFolderKind; baslik: string; kinds: readonly FunctionKind[] }[] = [
  { tur: 'fonksiyonlar', baslik: 'Fonksiyonlar', kinds: ['f', 'a', 'w'] },
  { tur: 'prosedurler', baslik: 'Prosedürler', kinds: ['p'] },
];

const FUNCTION_MARKS: Partial<Record<FunctionKind, ObjectMark>> = { a: 'aggregate', w: 'window' };

const folderOf = (tur: SchemaFolderKind, baslik: string, nesneler: SchemaObject[]): SchemaFolder[] =>
  nesneler.length === 0 ? [] : [{ tur, baslik, sayi: nesneler.length, nesneler }];

/** Şemanın katalogdaki nesnelerinden sıralı klasörler; boş klasör yok. `pg_catalog`'un fonksiyonları gezgine girmez. */
export function schemaFolders(catalog: Catalog, schema: string): SchemaFolder[] {
  const relations = searchTables(catalog, [schema], '');
  // Katalog sırası (şema, ad; aşırı yüklemeler okunduğu sırada) korunur.
  const functions = schema === 'pg_catalog' ? [] : catalog.fonksiyonlar.filter((f) => f.sema === schema);
  return [
    ...RELATION_FOLDERS.flatMap(({ tur, baslik, kinds }) =>
      folderOf(
        tur,
        baslik,
        relations
          .filter((r) => kinds.includes(r.tur))
          .map((r): SchemaObject => {
            const cocuklar = childFolders(catalog, r);
            return { ad: r.ad, isaret: MARKS[r.tur] ?? null, iliski: r, ...(cocuklar && { cocuklar }) };
          }),
      ),
    ),
    ...FUNCTION_FOLDERS.flatMap(({ tur, baslik, kinds }) =>
      folderOf(
        tur,
        baslik,
        functions
          .filter((f) => kinds.includes(f.tur))
          .map((f) => ({ ad: f.ad, etiket: `${f.ad}(${f.argumanlar})`, isaret: FUNCTION_MARKS[f.tur] ?? null, fonksiyon: f })),
      ),
    ),
    ...folderOf(
      'sequenceler',
      "Sequence'ler",
      catalog.sequenceler
        .filter((s) => s.sema === schema)
        .map((s) => ({ ad: s.ad, sahipEtiketi: s.sahip ? `${s.sahip.tablo}.${s.sahip.kolon}` : null, sequence: s })),
    ),
  ];
}

/** Klasör ağacının düğüm anahtarları; arayüz kendi anahtar şemasını verir. */
export interface FolderKeys {
  folder: (folder: SchemaFolder) => string;
  object: (folder: SchemaFolder, object: SchemaObject) => string;
  /** Nesnenin altındaki klasör (Index'ler, Trigger'lar). */
  childFolder: (folder: SchemaFolder, object: SchemaObject, child: SchemaChildFolder) => string;
  /** Nesnenin altındaki index ya da trigger. */
  child: (folder: SchemaFolder, object: SchemaObject, child: SchemaChildFolder, item: SchemaChild) => string;
}

/**
 * Klasör ağacının arama düğümleri: nesne, index ve trigger ad ve `şema.ad` ile aranır; klasör
 * başlıkları aranmaz, altında eşleşme varsa açılır (index ya da trigger eşleşince klasörü ve
 * ilişkisi de).
 */
export function folderSearchNodes(folders: readonly SchemaFolder[], schema: string, keys: FolderKeys): SearchNode[] {
  const texts = (ad: string) => [ad, `${schema}.${ad}`];
  return folders.map((f) => ({
    key: keys.folder(f),
    metinler: [],
    cocuklar: f.nesneler.map((n) => ({
      key: keys.object(f, n),
      metinler: texts(n.ad),
      cocuklar: ('iliski' in n ? (n.cocuklar ?? []) : []).map((c) => ({
        key: keys.childFolder(f, n, c),
        metinler: [],
        cocuklar: c.nesneler.map((i) => ({ key: keys.child(f, n, c, i), metinler: texts(i.ad), cocuklar: [] })),
      })),
    })),
  }));
}

const ONDALIK = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });

/** `pg_class.reltuples` kısa biçimde (`≈484`, `≈12k`, `≈2,3M`); hiç analiz edilmediyse (`-1`) boş. */
export function compactRowCount(reltuples: number): string {
  if (reltuples < 0) return '';
  const n = Math.round(reltuples);
  if (n < 1000) return `≈${n}`;
  const [deger, birim] = n < 999_500 ? [n / 1000, 'k'] : [n / 1_000_000, 'M'];
  return `≈${deger < 10 ? ONDALIK.format(deger) : Math.round(deger)}${birim}`;
}
