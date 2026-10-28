import { useEffect, useState, type FormEvent } from 'react';
import axios from 'axios';
import type { ClosedOperation, Dividend } from '../utils/dashboardUtils';

const money = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const localToday = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const dateLabel = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR');
const fieldStyle = { padding: '0.8rem', background: 'var(--bg-dark)', color: 'var(--text-main)', border: '1px solid var(--glass-border)', borderRadius: 10, width: '100%' };

export function ResultsView({ operations, loading, symbols }: { operations: ClosedOperation[]; loading: boolean; symbols: string[] }) {
    const [dividends, setDividends] = useState<Dividend[]>([]);
    const [dividendsLoading, setDividendsLoading] = useState(true);
    const [symbol, setSymbol] = useState('');
    const [amount, setAmount] = useState('');
    const [receivedAt, setReceivedAt] = useState(localToday);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let cancelled = false;
        axios.get<Dividend[]>('/api/portfolio/dividends')
            .then(response => { if (!cancelled) setDividends(response.data); })
            .catch(() => { if (!cancelled) setError('Não foi possível carregar os dividendos.'); })
            .finally(() => { if (!cancelled) setDividendsLoading(false); });
        return () => { cancelled = true; };
    }, []);

    const saveDividend = async (event: FormEvent) => {
        event.preventDefault();
        if (saving) return;
        setSaving(true);
        setError('');
        try {
            const response = await axios.post<Dividend>('/api/portfolio/dividends', {
                symbol: symbol.trim(), amount: Number(amount), receivedAt
            });
            setDividends(current => [response.data, ...current].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || b.id - a.id));
            setSymbol('');
            setAmount('');
        } catch (failure: any) {
            setError(failure?.response?.data?.error || 'Não foi possível guardar o dividendo.');
        } finally {
            setSaving(false);
        }
    };

    const deleteDividend = async (dividend: Dividend) => {
        if (!window.confirm(`Excluir o dividendo de ${money(dividend.amount)} recebido de ${dividend.symbol}?`)) return;
        setError('');
        try {
            await axios.delete(`/api/portfolio/dividends/${dividend.id}`);
            setDividends(current => current.filter(item => item.id !== dividend.id));
        } catch (failure: any) {
            setError(failure?.response?.data?.error || 'Não foi possível excluir o dividendo.');
        }
    };

    if (loading || dividendsLoading) return <p style={{ color: 'var(--text-muted)' }}>Carregando resultados…</p>;

    const invested = operations.reduce((sum, operation) => sum + operation.quantity * operation.averagePrice, 0);
    const proceeds = operations.reduce((sum, operation) => sum + operation.quantity * operation.salePrice - operation.fees, 0);
    const saleProfit = proceeds - invested;
    const dividendTotal = dividends.reduce((sum, dividend) => sum + dividend.amount, 0);
    const totalResult = saleProfit + dividendTotal;
    const wins = operations.filter(operation => operation.profit > 0).length;
    const losses = operations.filter(operation => operation.profit < 0).length;
    const cards = [
        { label: 'Resultado realizado total', value: money(totalResult), color: totalResult >= 0 ? 'var(--accent-emerald)' : 'var(--accent-rose)' },
        { label: 'Lucro das vendas', value: money(saleProfit), color: saleProfit >= 0 ? 'var(--accent-emerald)' : 'var(--accent-rose)' },
        { label: 'Dividendos recebidos', value: money(dividendTotal), color: 'var(--accent-emerald)' },
        { label: 'Retorno nas vendas', value: invested > 0 ? `${(saleProfit / invested * 100).toFixed(2)}%` : '0,00%' },
        { label: 'Valor investido nas vendas', value: money(invested) },
        { label: 'Valor líquido das vendas', value: money(proceeds) },
        { label: 'Operações fechadas', value: String(operations.length) },
        { label: 'Vendas positivas / negativas', value: `${wins} / ${losses}` }
    ];

    return <div style={{ maxWidth: 1500, margin: '0 auto', display: 'grid', gap: '1.5rem' }}>
        <div>
            <h2 style={{ margin: '0 0 0.4rem' }}>Resultados</h2>
            <p style={{ margin: 0, color: 'var(--text-muted)' }}>O resultado total soma vendas fechadas e dividendos registrados. O retorno percentual considera apenas as vendas. Impostos e outros proventos não entram nos cálculos.</p>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '1rem' }}>
            {cards.map(card => <div key={card.label} className="glass-card" style={{ padding: '1.4rem', borderRadius: 16 }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>{card.label}</span>
                <strong style={{ display: 'block', marginTop: 8, fontSize: '1.35rem', color: card.color || 'var(--text-main)' }}>{card.value}</strong>
            </div>)}
        </div>

        <section className="glass-card" style={{ padding: '1.5rem', borderRadius: 16 }}>
            <h3 style={{ marginTop: 0 }}>Dividendos recebidos</h3>
            <form onSubmit={saveDividend} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', alignItems: 'end' }}>
                <label>Ativo
                    <input required maxLength={80} value={symbol} onChange={event => setSymbol(event.target.value.toUpperCase())} list="dividend-symbols" placeholder="Ex.: PETR4" style={{ ...fieldStyle, display: 'block', marginTop: 6 }} />
                    <datalist id="dividend-symbols">{[...new Set([...symbols, ...operations.map(item => item.symbol), ...dividends.map(item => item.symbol)])].map(item => <option key={item} value={item} />)}</datalist>
                </label>
                <label>Valor recebido (R$)
                    <input required type="number" min="0.01" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} placeholder="0,00" style={{ ...fieldStyle, display: 'block', marginTop: 6 }} />
                </label>
                <label>Data do recebimento
                    <input required type="date" value={receivedAt} onChange={event => setReceivedAt(event.target.value)} style={{ ...fieldStyle, display: 'block', marginTop: 6 }} />
                </label>
                <button type="submit" disabled={saving} style={{ background: 'var(--accent-emerald)', color: '#06120d', border: 0, borderRadius: 10, padding: '0.85rem 1rem', fontWeight: 800, cursor: saving ? 'wait' : 'pointer' }}>{saving ? 'Guardando…' : 'Adicionar dividendo'}</button>
            </form>
            {error && <p role="alert" style={{ color: 'var(--accent-rose)' }}>{error}</p>}
            {dividends.length === 0 ? <p style={{ color: 'var(--text-muted)', marginBottom: 0 }}>Ainda não há dividendos registrados.</p> : <div style={{ overflowX: 'auto', marginTop: '1.5rem' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 450, textAlign: 'left' }}>
                    <thead><tr>{['Data', 'Ativo', 'Valor recebido', ''].map((label, index) => <th key={index} style={{ padding: '0.8rem', color: 'var(--text-muted)', borderBottom: '1px solid var(--glass-border)' }}>{label}</th>)}</tr></thead>
                    <tbody>{dividends.map(dividend => <tr key={dividend.id}>
                        <td style={{ padding: '0.8rem' }}>{dateLabel(dividend.receivedAt)}</td>
                        <td style={{ padding: '0.8rem', fontWeight: 800 }}>{dividend.symbol}</td>
                        <td style={{ padding: '0.8rem', color: 'var(--accent-emerald)', fontWeight: 800 }}>{money(dividend.amount)}</td>
                        <td style={{ padding: '0.8rem', textAlign: 'right' }}><button onClick={() => void deleteDividend(dividend)} style={{ background: 'transparent', color: 'var(--accent-rose)', border: 0, cursor: 'pointer' }} aria-label={`Excluir dividendo de ${dividend.symbol} recebido em ${dateLabel(dividend.receivedAt)}`}>Excluir</button></td>
                    </tr>)}</tbody>
                </table>
            </div>}
        </section>

        <section>
            <h3>Operações fechadas</h3>
            {operations.length === 0 ? <div className="glass-card" style={{ padding: '2rem', borderRadius: 16, color: 'var(--text-muted)' }}>
                Ainda não há operações fechadas. Abra um ativo na carteira e selecione “Fechar operação”.
            </div> : <div className="glass-card" style={{ overflowX: 'auto', borderRadius: 16 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 800, textAlign: 'left' }}>
                    <thead><tr>{['Data', 'Ativo', 'Quantidade', 'Preço médio', 'Preço de venda', 'Custos', 'Lucro', 'Retorno'].map(label =>
                        <th key={label} style={{ padding: '1rem', color: 'var(--text-muted)', borderBottom: '1px solid var(--glass-border)' }}>{label}</th>)}</tr></thead>
                    <tbody>{operations.map(operation => <tr key={operation.id}>
                        <td style={{ padding: '1rem' }}>{dateLabel(operation.closedAt)}</td>
                        <td style={{ padding: '1rem', fontWeight: 800 }}>{operation.symbol}</td>
                        <td style={{ padding: '1rem' }}>{operation.quantity.toLocaleString('pt-BR')}</td>
                        <td style={{ padding: '1rem' }}>{money(operation.averagePrice)}</td>
                        <td style={{ padding: '1rem' }}>{money(operation.salePrice)}</td>
                        <td style={{ padding: '1rem' }}>{money(operation.fees)}</td>
                        <td style={{ padding: '1rem', color: operation.profit >= 0 ? 'var(--accent-emerald)' : 'var(--accent-rose)', fontWeight: 800 }}>{money(operation.profit)}</td>
                        <td style={{ padding: '1rem', color: operation.profit >= 0 ? 'var(--accent-emerald)' : 'var(--accent-rose)' }}>{operation.returnPercent.toFixed(2)}%</td>
                    </tr>)}</tbody>
                </table>
            </div>}
        </section>
    </div>;
}
