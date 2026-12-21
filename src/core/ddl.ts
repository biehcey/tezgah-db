/**
 * DDL görünümünün metni: sunucunun katalogdan okuduğu satırlardan (Postgres'in `pg_get_*def`
 * çıktıları dahil) `;` ile biten ifadeler kurulur. Adlar şema nitelikli ve gerekiyorsa tırnaklıdır.
 * Her `tur` için bir okuyucu (sunucu, `src/server/ddl.ts`) ve bir üretici (burada) vardır; yeni tür
 * ikisini ekler. Sahiplik, yetkiler ve policy'ler yazılmaz.
 */
import type { SearchParams } from './gecmis-filtresi';
import { sqlLiteral } from './grid/sql';
import type { CatalogFunction } from './katalog';
import { identSql } from './tamamlama/adlar';

export const DDL_TURLERI = ['tablo', 'gorunum', 'matview', 'fonksiyon', 'prosedur', 'aggregate', 'sequence', 'index', 'trigger'] as const;
export type DdlTuru = (typeof DDL_TURLERI)[number];

/** Aşırı yüklemeyi seçen kimlik argümanlarını isteyen türler. */
const ARGUMANLI: readonly DdlTuru[] = ['fonksiyon', 'prosedur', 'aggregate'];
/** Ait olduğu tablonun adını isteyen türler. */
const TABLOLU: readonly DdlTuru[] = ['index', 'trigger'];

/** `GET …/ddl` isteği: nesne adlarla (ham, tırnaksız) seçilir. */
export interface DdlIstegi {
  tur: DdlTuru;
  sema: string;
  ad: string;
  /** Fonksiyon, prosedür, aggregate: `pg_get_function_identity_arguments` metni (boş olabilir). */
  argumanlar?: string;
  /** Index ve trigger: ait olduğu ilişkinin adı (aynı şemada). */
  tablo?: string;
}

export interface DdlYaniti {
  ddl: string;
}

/** `404` gövdesinin `hata` değeri: nesne katalogda yok (gezgin eski bir katalogdan geliyor). */
export const NESNE_YOK = 'nesne-yok';

/** Sorgu parametrelerinden istek; eksik ya da geçersiz parametrede `null` (`400`). */
export function parseDdlRequest(params: SearchParams): DdlIstegi | null {
  const tur = params.get('tur');
  const sema = params.get('sema');
  const ad = params.get('ad');
  if (!tur || !(DDL_TURLERI as readonly string[]).includes(tur) || !sema || !ad) return null;
  const istek: DdlIstegi = { tur: tur as DdlTuru, sema, ad };
  if (ARGUMANLI.includes(istek.tur)) {
    const argumanlar = params.get('argumanlar');
    if (argumanlar === null) return null;
    istek.argumanlar = argumanlar;
  }
  if (TABLOLU.includes(istek.tur)) {
    const tablo = params.get('tablo');
    if (!tablo) return null;
    istek.tablo = tablo;
  }
  return istek;
}

/** Fonksiyon klasöründeki aşırı yüklemenin DDL isteği: window fonksiyonu `fonksiyon`, aggregate `aggregate`. */
export function functionDdlRequest(f: CatalogFunction): DdlIstegi {
  const tur: DdlTuru = f.tur === 'p' ? 'prosedur' : f.tur === 'a' ? 'aggregate' : 'fonksiyon';
  return { tur, sema: f.sema, ad: f.ad, argumanlar: f.kimlikArgumanlari };
}

/** İsteğin URL parametreleri (`new URLSearchParams(...)` için). */
export function ddlSearchParams(istek: DdlIstegi): Record<string, string> {
  const params: Record<string, string> = { tur: istek.tur, sema: istek.sema, ad: istek.ad };
  if (istek.argumanlar !== undefined) params.argumanlar = istek.argumanlar;
  if (istek.tablo !== undefined) params.tablo = istek.tablo;
  return params;
}

/** `şema.ad`, parçaları gerekiyorsa tırnaklı. */
export const nitelikliAd = (sema: string, ad: string) => `${identSql(sema)}.${identSql(ad)}`;

/** Sondaki boşluk ve `;` atılmış, tek `;` ile biten ifade. */
const ifade = (metin: string) => `${metin.trimEnd().replace(/;+$/, '').trimEnd()};`;

/** `COMMENT ON <nesne> <ad> IS '…';`; açıklama yoksa `null`. */
const aciklamaIfadesi = (nesne: string, ad: string, aciklama: string | null) =>
  aciklama === null ? null : `COMMENT ON ${nesne} ${ad} IS ${sqlLiteral(aciklama)};`;

/** İfadeler boş satırla ayrılır; metin satır sonuyla biter. */
const birlestir = (ifadeler: (string | null)[]) => `${ifadeler.filter((s) => s !== null).join('\n\n')}\n`;

/** View ve materialized view: `pg_get_viewdef(oid, true)` ve `obj_description`. */
export interface ViewSatiri {
  sema: string;
  ad: string;
  tanim: string;
  aciklama: string | null;
}

/** Ad sırası (kod noktası; sunucunun `ORDER BY`'ından bağımsız, kararlı). */
export const adaGore = <T extends { ad: string }>(liste: readonly T[]): T[] => [...liste].sort((a, b) => (a.ad < b.ad ? -1 : a.ad > b.ad ? 1 : 0));

/** View: tanımı, ada göre trigger'ları (`INSTEAD OF` vb.) ve açıklaması. */
export function viewDdl({ sema, ad, tanim, aciklama }: ViewSatiri, triggerlar: readonly TriggerSatiri[] = []): string {
  const nitelikli = nitelikliAd(sema, ad);
  return birlestir([
    ifade(`CREATE OR REPLACE VIEW ${nitelikli} AS\n${tanim}`),
    ...adaGore(triggerlar).flatMap(triggerIfadeleri),
    aciklamaIfadesi('VIEW', nitelikli, aciklama),
  ]);
}

/**
 * Index: `pg_get_indexdef` ve `obj_description`; PK, unique ya da exclusion constraint'inin
 * index'iyse (`pg_constraint.conindid`) constraint'in adı, `pg_get_constraintdef` metni ve açıklaması.
 */
export interface IndexSatiri {
  sema: string;
  /** Index'in ilişkisi (tablo, bölümlü tablo ya da materialized view; aynı şemada). */
  tablo: string;
  ad: string;
  tanim: string;
  aciklama: string | null;
  kisitAdi: string | null;
  kisitTanimi: string | null;
  kisitAciklamasi: string | null;
}

/**
 * Index'in ifadeleri (tablo ve materialized view DDL'i de kullanır): constraint'e bağlıysa
 * `ALTER TABLE … ADD CONSTRAINT`, değilse `pg_get_indexdef`; ardından açıklamaları.
 */
export function indexIfadeleri(i: IndexSatiri): string[] {
  const tablo = nitelikliAd(i.sema, i.tablo);
  const kisit =
    i.kisitAdi !== null && i.kisitTanimi !== null
      ? [
          ifade(`ALTER TABLE ${tablo} ADD CONSTRAINT ${identSql(i.kisitAdi)} ${i.kisitTanimi}`),
          aciklamaIfadesi('CONSTRAINT', `${identSql(i.kisitAdi)} ON ${tablo}`, i.kisitAciklamasi),
        ]
      : [ifade(i.tanim)];
  return [...kisit, aciklamaIfadesi('INDEX', nitelikliAd(i.sema, i.ad), i.aciklama)].filter((s) => s !== null);
}

export function indexDdl(i: IndexSatiri): string {
  return birlestir(indexIfadeleri(i));
}

/** Trigger: `pg_get_triggerdef(oid, true)` ve `obj_description`. */
export interface TriggerSatiri {
  sema: string;
  /** Trigger'ın tablosu ya da view'ı (aynı şemada). */
  tablo: string;
  ad: string;
  tanim: string;
  aciklama: string | null;
}

/** Trigger'ın ifadeleri (tablo ve view DDL'i de kullanır): tanımı ve açıklaması. */
export function triggerIfadeleri(t: TriggerSatiri): string[] {
  const aciklama = aciklamaIfadesi('TRIGGER', `${identSql(t.ad)} ON ${nitelikliAd(t.sema, t.tablo)}`, t.aciklama);
  return aciklama === null ? [ifade(t.tanim)] : [ifade(t.tanim), aciklama];
}

export function triggerDdl(t: TriggerSatiri): string {
  return birlestir(triggerIfadeleri(t));
}

/** Materialized view: tanımı, ada göre index'leri ve açıklaması. */
export function matviewDdl({ sema, ad, tanim, aciklama }: ViewSatiri, indexler: readonly IndexSatiri[] = []): string {
  const nitelikli = nitelikliAd(sema, ad);
  return birlestir([
    ifade(`CREATE MATERIALIZED VIEW ${nitelikli} AS\n${tanim}`),
    ...adaGore(indexler).flatMap(indexIfadeleri),
    aciklamaIfadesi('MATERIALIZED VIEW', nitelikli, aciklama),
  ]);
}

/** Fonksiyon (window dahil) ve prosedür: `pg_get_functiondef` ve `obj_description`. */
export interface FonksiyonSatiri {
  tur: 'fonksiyon' | 'prosedur';
  sema: string;
  ad: string;
  /** `pg_get_function_identity_arguments`: açıklamanın imzası. */
  kimlikArgumanlari: string;
  tanim: string;
  aciklama: string | null;
}

export function fonksiyonDdl({ tur, sema, ad, kimlikArgumanlari, tanim, aciklama }: FonksiyonSatiri): string {
  const imza = `${nitelikliAd(sema, ad)}(${kimlikArgumanlari})`;
  return birlestir([ifade(tanim), aciklamaIfadesi(tur === 'prosedur' ? 'PROCEDURE' : 'FUNCTION', imza, aciklama)]);
}

/**
 * Aggregate: `pg_aggregate` alanları metin olarak (fonksiyonlar `regproc`, tip `format_type`, sıralama
 * operatörü `regoper`); boş alan `null`. Moving-aggregate ve paralel güvenlik alanları yazılmaz.
 */
export interface AggregateSatiri {
  sema: string;
  ad: string;
  kimlikArgumanlari: string;
  sfunc: string;
  stype: string;
  finalfunc: string | null;
  combinefunc: string | null;
  initcond: string | null;
  sortop: string | null;
  aciklama: string | null;
}

export function aggregateDdl(row: AggregateSatiri): string {
  const imza = `${nitelikliAd(row.sema, row.ad)}(${row.kimlikArgumanlari})`;
  const alanlar: [string, string | null][] = [
    ['SFUNC', row.sfunc],
    ['STYPE', row.stype],
    ['FINALFUNC', row.finalfunc],
    ['COMBINEFUNC', row.combinefunc],
    ['INITCOND', row.initcond === null ? null : sqlLiteral(row.initcond)],
    // `regoper` görünmeyen operatörü `şema.op` yazar; o biçim yalnızca `OPERATOR(…)` içinde geçerli.
    ['SORTOP', row.sortop?.includes('.') ? `OPERATOR(${row.sortop})` : row.sortop],
  ];
  const govde = alanlar
    .filter((a): a is [string, string] => a[1] !== null)
    .map(([ad, deger]) => `    ${ad} = ${deger}`)
    .join(',\n');
  return birlestir([ifade(`CREATE AGGREGATE ${imza} (\n${govde}\n)`), aciklamaIfadesi('AGGREGATE', imza, row.aciklama)]);
}

/**
 * Sequence: `pg_sequences` satırı (sayılar `bigint` olduğu için metin) ve `pg_depend`'deki sahip
 * kolon (`a`: serial / `OWNED BY`, `i`: identity; sahip tablo sequence'le aynı şemada).
 */
export interface SequenceSatiri {
  sema: string;
  ad: string;
  /** `format_type` metni: `smallint`, `integer`, `bigint`. */
  tip: string;
  artis: string;
  enKucuk: string;
  enBuyuk: string;
  baslangic: string;
  onbellek: string;
  dongu: boolean;
  sahipTablo: string | null;
  sahipKolon: string | null;
  identity: boolean;
  aciklama: string | null;
}

/**
 * Bütün seçenekler açıkça yazılır; mevcut değer yazılmaz. Identity sequence'i kolonun parçasıdır:
 * başta bunu söyleyen yorum vardır, `OWNED BY` satırı yoktur (metin tek başına çalıştırılmak için değil).
 */
export function sequenceDdl(s: SequenceSatiri): string {
  const nitelikli = nitelikliAd(s.sema, s.ad);
  const sahip = s.sahipTablo !== null && s.sahipKolon !== null ? { tablo: s.sahipTablo, kolon: s.sahipKolon } : null;
  const yorum =
    sahip && s.identity ? `-- ${identSql(sahip.tablo)}.${identSql(sahip.kolon)} identity kolonunun sequence'idir; tanımı kolonun parçasıdır.\n` : '';
  const create = ifade(
    [
      `${yorum}CREATE SEQUENCE ${nitelikli} AS ${s.tip}`,
      `  INCREMENT BY ${s.artis}`,
      `  MINVALUE ${s.enKucuk}`,
      `  MAXVALUE ${s.enBuyuk}`,
      `  START WITH ${s.baslangic}`,
      `  CACHE ${s.onbellek}`,
      s.dongu ? '  CYCLE' : '  NO CYCLE',
    ].join('\n'),
  );
  const ownedBy = sahip && !s.identity ? `ALTER SEQUENCE ${nitelikli} OWNED BY ${nitelikliAd(s.sema, sahip.tablo)}.${identSql(sahip.kolon)};` : null;
  return birlestir([create, ownedBy, aciklamaIfadesi('SEQUENCE', nitelikli, s.aciklama)]);
}
