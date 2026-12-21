import { Table2 } from 'lucide-react';
import type { Connection } from '../../core/baglanti';
import { compactRowCount } from '../../core/gezgin';
import { searchTables } from '../../core/katalog';
import type { CatalogEntry } from '../katalog/kataloglar';
import type { MenuPosition } from '../ortak/Menu';
import { Yukleniyor } from '../ortak/Yukleniyor';
import { schemaKey, tableKey } from './anahtarlar';

interface Props {
  connection: Connection;
  database: string;
  schema: string;
  /** Veritabanının katalogu; henüz istenmediyse `undefined`. */
  entry: CatalogEntry | undefined;
  /** Arama: düğüm görünüyor mu, düğümün altı süzülmeden mi gösteriliyor. */
  shown: (key: string) => boolean;
  unfiltered: (key: string) => boolean;
  onOpenTable: (connection: Connection, database: string, schema: string, table: string) => void;
  onTableMenu: (connection: Connection, database: string, schema: string, table: string, at: MenuPosition) => void;
}

/** Açık şemanın altı: katalogdan tabloları, tahmini satır sayısıyla. */
export function SemaNesneleri({ connection, database, schema, entry, shown, unfiltered, onOpenTable, onTableMenu }: Props) {
  const all = entry?.katalog ? searchTables(entry.katalog, [schema], '') : [];
  const found = unfiltered(schemaKey(connection.id, database, schema)) ? all : all.filter((r) => shown(tableKey(connection.id, database, schema, r.ad)));
  return (
    <>
      {entry?.durum === 'hata' && <p className="uyari-metni kucuk agac-notu">Tablolar okunamadı: {entry.hata}</p>}
      {!entry?.katalog && entry?.durum !== 'hata' && (
        <p className="soluk kucuk agac-notu">
          <Yukleniyor>Tablolar yükleniyor…</Yukleniyor>
        </p>
      )}
      {entry?.katalog && all.length === 0 && <p className="soluk kucuk agac-notu">Bu şemada tablo yok.</p>}
      <ul aria-label={`${schema} tabloları`} className="agac-tablolari">
        {found.map((r) => (
          <li key={r.ad}>
            <button
              type="button"
              className="tablo-adi"
              title={`${schema}.${r.ad}`}
              onClick={() => onOpenTable(connection, database, schema, r.ad)}
              onContextMenu={(e) => {
                e.preventDefault();
                onTableMenu(connection, database, schema, r.ad, { x: e.clientX, y: e.clientY });
              }}
            >
              <span className="tablo-ikonu" aria-hidden="true">
                <Table2 />
              </span>
              {r.ad}
              <span className="tablo-sayisi" aria-hidden="true">
                {compactRowCount(r.reltuples)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
