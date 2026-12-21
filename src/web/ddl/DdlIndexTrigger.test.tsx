import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { connection, createFakeConnections, emptyCatalog, renderWithApi } from '../test/sahte-api';

const nav = () => screen.getByRole('navigation', { name: 'Bağlantılar' });
const panel = () => screen.getByRole('region', { name: / veritabanları$/ });

function setup() {
  const fake = createFakeConnections([connection({ databaseSelection: [{ database: 'app', schemas: null }] })]);
  fake.servers.set('b1', { databases: { app: ['public'] } });
  fake.catalogs.set(
    'b1/app',
    emptyCatalog({
      iliskiler: [
        {
          sema: 'public',
          ad: 'musteri',
          tur: 'r',
          kolonlar: [],
          pk: [],
          reltuples: 1,
        },
        {
          sema: 'public',
          ad: 'siparis',
          tur: 'r',
          kolonlar: [],
          pk: [],
          reltuples: 1,
        },
      ],
      indexler: [{ sema: 'public', iliski: 'musteri', ad: 'musteri_pkey', kisit: 'pk' }],
      // Aynı adlı trigger iki tabloda: istek tablosuyla ayrılır.
      triggerlar: [
        { sema: 'public', iliski: 'musteri', ad: 'denetim' },
        { sema: 'public', iliski: 'siparis', ad: 'denetim' },
      ],
    }),
  );
  fake.ddl = async (_hedef, istek) => `-- ${istek.tur} ${istek.tablo}.${istek.ad};\n`;
  const user = userEvent.setup();
  renderWithApi(<App />, fake.api);
  return { user, fake };
}

/** Tablonun Index'ler ve Trigger'lar klasörlerini açar; tablonun çocuk listesi. */
async function openChildren(user: ReturnType<typeof userEvent.setup>, table: string) {
  await user.click(await within(nav()).findByRole('button', { name: /Yerel/ }));
  await user.click(
    within(panel()).getByRole('button', {
      name: 'Bağlan ve tüm veritabanlarını listele',
    }),
  );
  await user.click(await within(panel()).findByRole('button', { name: 'app şemaları' }));
  await user.click(await within(panel()).findByRole('button', { name: 'public' }));
  await user.click(await within(panel()).findByRole('button', { name: /^Tablolar / }));
  await user.click(within(panel()).getByRole('button', { name: `${table} içeriği` }));
  const children = within(within(panel()).getByRole('list', { name: `${table} içeriği` }));
  for (const folder of children.queryAllByRole('button', {
    name: /^(Index'ler|Trigger'lar) /,
  }))
    await user.click(folder);
  return children;
}

describe('DDL görünümü: index ve trigger', () => {
  it('index satırına tıklamak DDL görünümünü index türü ve tablosuyla açar; Esc odağı satıra verir', async () => {
    const { user, fake } = setup();
    const children = await openChildren(user, 'musteri');
    const row = children.getByRole('button', { name: 'musteri_pkey PK' });
    await user.click(row);
    const dialog = screen.getByRole('dialog', {
      name: "Index public.musteri_pkey DDL'i",
    });
    expect(fake.ddlRequests).toEqual([
      {
        hedef: 'b1/app',
        tur: 'index',
        sema: 'public',
        ad: 'musteri_pkey',
        tablo: 'musteri',
      },
    ]);
    await waitFor(() =>
      expect(
        within(dialog).getByRole('textbox', {
          name: 'public.musteri_pkey DDL metni',
        }),
      ).toHaveTextContent('-- index musteri.musteri_pkey'),
    );
    // Tablo sekmesi açılmaz.
    expect(screen.queryByRole('region', { name: 'public.musteri tablosu' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(row).toHaveFocus();
  });

  it('trigger satırına tıklamak trigger türüyle ve kendi tablosuyla ister', async () => {
    const { user, fake } = setup();
    const children = await openChildren(user, 'siparis');
    await user.click(children.getByRole('button', { name: 'denetim' }));
    expect(screen.getByRole('dialog', { name: "Trigger public.denetim DDL'i" })).toBeInTheDocument();
    expect(fake.ddlRequests).toEqual([
      {
        hedef: 'b1/app',
        tur: 'trigger',
        sema: 'public',
        ad: 'denetim',
        tablo: 'siparis',
      },
    ]);
  });

  it('index ve trigger menüsünde "DDL\'i göster" ve "Adı kopyala"; menüden açılan pencere kapanınca odak satıra döner', async () => {
    const { user, fake } = setup();
    const children = await openChildren(user, 'musteri');
    const row = children.getByRole('button', { name: 'denetim' });
    await user.pointer({ keys: '[MouseRight]', target: row });
    const items = within(screen.getByRole('menu', { name: 'public.denetim menüsü' })).getAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual(["DDL'i göster", 'Adı kopyala']);
    await user.click(items[0]!);
    expect(screen.getByRole('dialog', { name: "Trigger public.denetim DDL'i" })).toBeInTheDocument();
    expect(fake.ddlRequests).toEqual([
      {
        hedef: 'b1/app',
        tur: 'trigger',
        sema: 'public',
        ad: 'denetim',
        tablo: 'musteri',
      },
    ]);
    await user.keyboard('{Escape}');
    expect(row).toHaveFocus();

    await user.pointer({
      keys: '[MouseRight]',
      target: children.getByRole('button', { name: 'musteri_pkey PK' }),
    });
    await user.click(screen.getByRole('menuitem', { name: "DDL'i göster" }));
    expect(fake.ddlRequests.at(-1)).toEqual({
      hedef: 'b1/app',
      tur: 'index',
      sema: 'public',
      ad: 'musteri_pkey',
      tablo: 'musteri',
    });
  });
});
