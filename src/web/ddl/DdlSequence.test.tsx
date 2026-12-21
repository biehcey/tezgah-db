import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { connection, createFakeConnections, emptyCatalog, renderWithApi } from '../test/sahte-api';

const nav = () => screen.getByRole('navigation', { name: 'Bağlantılar' });
const panel = () => screen.getByRole('region', { name: / veritabanları$/ });

const SEQ_DDL = 'CREATE SEQUENCE public.fatura_no AS bigint\n  INCREMENT BY 1\n  MINVALUE 1\n  MAXVALUE 9223372036854775807\n  START WITH 1\n  CACHE 1\n  NO CYCLE;\n';

function setup() {
  const fake = createFakeConnections([connection({ databaseSelection: [{ database: 'app', schemas: null }] })]);
  fake.servers.set('b1', { databases: { app: ['public'] } });
  fake.catalogs.set('b1/app', emptyCatalog({ sequenceler: [{ sema: 'public', ad: 'fatura_no', sahip: null }] }));
  fake.ddl = async (_hedef, istek) => (istek.tur === 'sequence' && istek.ad === 'fatura_no' ? SEQ_DDL : undefined);
  const user = userEvent.setup();
  renderWithApi(<App />, fake.api);
  return { user, fake };
}

async function sequenceRow(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await within(nav()).findByRole('button', { name: /Yerel/ }));
  await user.click(within(panel()).getByRole('button', { name: 'Bağlan ve tüm veritabanlarını listele' }));
  await user.click(await within(panel()).findByRole('button', { name: 'app şemaları' }));
  await user.click(await within(panel()).findByRole('button', { name: 'public' }));
  await user.click(await within(panel()).findByRole('button', { name: /^Sequence'ler / }));
  return within(panel()).getByRole('button', { name: 'fatura_no' });
}

describe('DDL görünümü: sequence', () => {
  it('sequence satırına tıklamak DDL görünümünü açar ve sequence türüyle ister; Esc odağı satıra verir', async () => {
    const { user, fake } = setup();
    const row = await sequenceRow(user);
    await user.click(row);
    const dialog = screen.getByRole('dialog', { name: "Sequence public.fatura_no DDL'i" });
    expect(fake.ddlRequests).toEqual([{ hedef: 'b1/app', tur: 'sequence', sema: 'public', ad: 'fatura_no' }]);
    await waitFor(() => expect(within(dialog).getByRole('textbox', { name: 'public.fatura_no DDL metni' })).toHaveTextContent('CREATE SEQUENCE'));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(row).toHaveFocus();
  });

  it('sağ tık menüsünde "DDL\'i göster" ve "Adı kopyala"', async () => {
    const { user, fake } = setup();
    const row = await sequenceRow(user);
    await user.pointer({ keys: '[MouseRight]', target: row });
    const items = within(screen.getByRole('menu', { name: 'public.fatura_no menüsü' })).getAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual(["DDL'i göster", 'Adı kopyala']);
    await user.click(items[0]!);
    expect(screen.getByRole('dialog', { name: "Sequence public.fatura_no DDL'i" })).toBeInTheDocument();
    expect(fake.ddlRequests).toEqual([{ hedef: 'b1/app', tur: 'sequence', sema: 'public', ad: 'fatura_no' }]);
    await user.keyboard('{Escape}');
    expect(row).toHaveFocus();
  });
});
