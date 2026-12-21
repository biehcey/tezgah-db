import type { KeyboardEvent } from 'react';
import { Folder, Layers, ListOrdered, SquareFunction, Table2, View, Workflow, type LucideIcon } from 'lucide-react';
import type { Connection } from '../../core/baglanti';
import { compactRowCount, objectLabel, schemaFolders, type ObjectMark, type SchemaFolderKind } from '../../core/gezgin';
import type { CatalogFunction, RelationKind } from '../../core/katalog';
import type { DdlIstegi } from '../../core/ddl';
import type { CatalogEntry } from '../katalog/kataloglar';
import type { MenuPosition } from '../ortak/Menu';
import { AcKapaOku } from '../ortak/ikonlar';
import { Yukleniyor } from '../ortak/Yukleniyor';
import { schemaFolderKeys, schemaKey } from './anahtarlar';

interface Props {
  connection: Connection;
  database: string;
  schema: string;
  /** Veritabanının katalogu; henüz istenmediyse `undefined`. */
  entry: CatalogEntry | undefined;
  /** Arama: düğüm görünüyor mu, düğümün altı süzülmeden mi gösteriliyor. */
  shown: (key: string) => boolean;
  unfiltered: (key: string) => boolean;
  /** Ağacın aç/kapa durumu (arama açtıkları dahil). */
  isOpen: (key: string) => boolean;
  toggle: (key: string, next?: boolean) => void;
  onOpenTable: (connection: Connection, database: string, schema: string, table: string) => void;
  onTableMenu: (connection: Connection, database: string, schema: string, table: string, at: MenuPosition, kind?: RelationKind) => void;
  onSequenceMenu: (connection: Connection, database: string, schema: string, sequence: string, at: MenuPosition) => void;
  onShowDdl: (connection: Connection, database: string, istek: DdlIstegi, opener: Element | null) => void;
  /** Fonksiyon ya da prosedür satırına sağ tık. */
  onFunctionMenu: (fonksiyon: CatalogFunction, at: MenuPosition) => void;
}

/** Klasör türü başına nesne ikonu ve listenin erişilebilir adı (`public tabloları`). */
const FOLDER_VIEW: Record<SchemaFolderKind, { icon: LucideIcon; liste: string }> = {
  tablolar: { icon: Table2, liste: 'tabloları' },
  gorunumler: { icon: View, liste: 'görünümleri' },
  matviewler: { icon: Layers, liste: "materialized view'ları" },
  fonksiyonlar: { icon: SquareFunction, liste: 'fonksiyonları' },
  prosedurler: { icon: Workflow, liste: 'prosedürleri' },
  sequenceler: { icon: ListOrdered, liste: "sequence'leri" },
};

const MARK_TEXT: Record<ObjectMark, { metin: string; aciklama: string }> = {
  bolumlu: { metin: 'bölümlü', aciklama: 'Bölümlü tablo' },
  foreign: { metin: 'foreign', aciklama: 'Foreign tablo' },
  aggregate: { metin: 'aggregate', aciklama: 'Aggregate fonksiyonu' },
  window: { metin: 'window', aciklama: 'Window fonksiyonu' },
};

/**
 * Açık şemanın altı: katalogdaki Şema nesneleri türlerine göre sayılı klasörlerde (boş klasör yok).
 * Klasörler kapalı başlar; ←/→ kapatıp açar. Tablo, view ve materialized view'a tıklamak Tablo
 * sekmesini açar; sequence'e tıklamak DDL görünümünü açar; fonksiyon ve prosedür (aşırı yükleme
 * başına `ad(argümanlar)`) yalnızca sağ tık menüsü sunar. Sequence'in yanında bağlı olduğu
 * `tablo.kolon` soluk yazar.
 */
export function SemaNesneleri(props: Props) {
  const { connection, database, schema, entry, shown, unfiltered, isOpen, toggle } = props;
  const folders = entry?.katalog ? schemaFolders(entry.katalog, schema) : [];
  const keys = schemaFolderKeys(connection.id, database, schema);
  const schemaFull = unfiltered(schemaKey(connection.id, database, schema));
  return (
    <>
      {entry?.durum === 'hata' && <p className="uyari-metni kucuk agac-notu">Tablolar okunamadı: {entry.hata}</p>}
      {!entry?.katalog && entry?.durum !== 'hata' && (
        <p className="soluk kucuk agac-notu">
          <Yukleniyor>Tablolar yükleniyor…</Yukleniyor>
        </p>
      )}
      {entry?.katalog && folders.length === 0 && <p className="soluk kucuk agac-notu">Bu şemada nesne yok.</p>}
      {folders.length > 0 && (
        <ul aria-label={`${schema} nesneleri`} className="agac-klasorleri">
          {folders
            .filter((f) => schemaFull || shown(keys.folder(f)))
            .map((f) => {
              const key = keys.folder(f);
              const expanded = isOpen(key);
              const full = schemaFull || unfiltered(key);
              const { icon: Icon, liste } = FOLDER_VIEW[f.tur];
              const onKeyDown = (e: KeyboardEvent) => {
                if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                e.preventDefault();
                toggle(key, e.key === 'ArrowRight');
              };
              return (
                <li key={f.tur}>
                  <button type="button" className="nesne-klasoru" aria-expanded={expanded} onClick={() => toggle(key)} onKeyDown={onKeyDown}>
                    <span className="agac-oku" aria-hidden="true">
                      <AcKapaOku acik={expanded} />
                    </span>
                    <Folder aria-hidden="true" className="klasor-ikonu" />
                    {f.baslik} <span className="sayi">{f.sayi}</span>
                  </button>
                  {expanded && (
                    <ul aria-label={`${schema} ${liste}`} className="agac-tablolari">
                      {f.nesneler
                        .filter((n) => full || shown(keys.object(f, n)))
                        .map((n) => (
                          <li key={objectLabel(n)}>
                            <button
                              type="button"
                              className="tablo-adi"
                              title={`${schema}.${objectLabel(n)}`}
                              // Fonksiyon ve prosedüre tıklamak henüz bir şey açmaz (DDL görünümü ayrı ticket).
                              onClick={(e) => {
                                if ('iliski' in n) props.onOpenTable(connection, database, schema, n.ad);
                                else if ('sequence' in n) props.onShowDdl(connection, database, { tur: 'sequence', sema: schema, ad: n.ad }, e.currentTarget);
                              }}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                // Menüden açılan pencere kapanınca odak bu satıra döner.
                                e.currentTarget.focus();
                                const at = { x: e.clientX, y: e.clientY };
                                if ('iliski' in n) props.onTableMenu(connection, database, schema, n.ad, at, n.iliski.tur);
                                else if ('fonksiyon' in n) props.onFunctionMenu(n.fonksiyon, at);
                                else props.onSequenceMenu(connection, database, schema, n.ad, at);
                              }}
                            >
                              <span className="tablo-ikonu" aria-hidden="true">
                                <Icon />
                              </span>
                              {objectLabel(n)}
                              {'isaret' in n && n.isaret && (
                                <>
                                  {' '}
                                  <span className="nesne-isareti" title={MARK_TEXT[n.isaret].aciklama}>
                                    {MARK_TEXT[n.isaret].metin}
                                  </span>
                                </>
                              )}
                              {'sequence' in n && n.sahipEtiketi && (
                                <>
                                  {' '}
                                  <span className="nesne-isareti" title={n.sequence.sahip?.identity ? 'Identity kolonunun sequence’i' : 'Kolona bağlı (OWNED BY)'}>
                                    {n.sahipEtiketi}
                                  </span>
                                </>
                              )}
                              {'iliski' in n && (
                                <span className="tablo-sayisi" aria-hidden="true">
                                  {compactRowCount(n.iliski.reltuples)}
                                </span>
                              )}
                            </button>
                          </li>
                        ))}
                    </ul>
                  )}
                </li>
              );
            })}
        </ul>
      )}
    </>
  );
}
