/**
 * Kenar çubuğundaki gezgin ağacı (klasör › bağlantı › veritabanı › şema › tablo): tek arama
 * kutusunun neyi gösterip neyi açtığı, şemanın altındaki nesne klasörleri ve tablo satırındaki
 * tahmini satır sayısı.
 */
import { searchTables, type Catalog, type CatalogRelation, type IndexConstraint, type RelationKind } from './katalog';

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
export type SchemaFolderKind = 'tablolar' | 'gorunumler' | 'matviewler';

/** Tablolar klasöründeki sıradan olmayan tablonun işareti: bölümlü (`p`) ya da foreign (`f`). */
export type ObjectMark = 'bolumlu' | 'foreign';

/** Klasördeki bir Şema nesnesi (şimdilik yalnızca ilişkiler). */
export interface SchemaObject {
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

/** Şemanın katalogdaki nesnelerinden sıralı klasörler; boş klasör yok. */
export function schemaFolders(catalog: Catalog, schema: string): SchemaFolder[] {
  const relations = searchTables(catalog, [schema], '');
  return RELATION_FOLDERS.flatMap(({ tur, baslik, kinds }) => {
    const nesneler = relations
      .filter((r) => kinds.includes(r.tur))
      .map((r): SchemaObject => {
        const cocuklar = childFolders(catalog, r);
        return { ad: r.ad, isaret: MARKS[r.tur] ?? null, iliski: r, ...(cocuklar && { cocuklar }) };
      });
    return nesneler.length === 0 ? [] : [{ tur, baslik, sayi: nesneler.length, nesneler }];
  });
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
      cocuklar: (n.cocuklar ?? []).map((c) => ({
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
