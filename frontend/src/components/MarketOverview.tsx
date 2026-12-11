import { useEffect, useState } from 'react';
import axios from 'axios';
import './MarketOverview.css';

type Quote = { symbol: string; name: string; unit: string; price: number | null; change: number | null; asOf: string | null };
type Snapshot = { rows: Quote[]; stale: boolean };
const signed = new Intl.NumberFormat('pt-BR', { signDisplay: 'exceptZero', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const absolute = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

function headline(rows: Quote[]) {
    // Compare each instrument to its own previous close. Trading calendars differ.
    const dated = rows.filter(r => r.change !== null && r.asOf);
    if (!dated.length) return 'Variações com data de referência ainda indisponíveis.';
    const latest = dated.reduce((a, b) => a.asOf! > b.asOf! ? a : b);
    const day = date.format(new Date(latest.asOf!)).split(',')[0];
    const sameDay = dated.filter(r => date.format(new Date(r.asOf!)).split(',')[0] === day);
    const most = sameDay.reduce((a, b) => Math.abs(a.change!) >= Math.abs(b.change!) ? a : b);
    if (most.change === 0) return 'Os indicadores com cotação em ' + day + ' ficaram estáveis frente ao fechamento anterior.';
    return most.name + (most.change! > 0 ? ' subiu ' : ' caiu ') + absolute.format(Math.abs(most.change!)) + '% em relação ao fechamento anterior' +
        (sameDay.length > 1 ? ', a maior oscilação entre os indicadores com cotação em ' : ', segundo a cotação de ') + day + '.';
}

export function MarketOverview() {
    const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
    const [error, setError] = useState(false);
    const [loading, setLoading] = useState(true);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        setLoading(true);
        setError(false);
        axios.get<Snapshot>('/api/market/overview', { signal: controller.signal, timeout: 15000 })
            .then(({ data }) => { if (!controller.signal.aborted) setSnapshot(data); })
            .catch(() => { if (!controller.signal.aborted) setError(true); })
            .finally(() => { if (!controller.signal.aborted) setLoading(false); });
        return () => controller.abort();
    }, [attempt]);

    return <section className="glass-card analysis-section market-overview" aria-label="Resumo do mercado">
        <header><h3>Resumo do mercado</h3><button type="button" className="analysis-button" disabled={loading} onClick={() => setAttempt(n => n + 1)}>Atualizar</button></header>
        {loading && <p role="status">Consultando cotações…</p>}
        {(error || snapshot?.stale) && <p role="status">Cotações indisponíveis no momento.{snapshot && ' Exibindo a última consulta disponível.'}</p>}
        {snapshot && <>
            <p>{headline(snapshot.rows)}</p>
            <dl>{snapshot.rows.map(row => <div key={row.symbol}>
                <dt>{row.name}<small>{row.asOf ? date.format(new Date(row.asOf)) : 'Sem horário informado'}</small></dt>
                <dd>{row.price === null ? 'Indisponível' : row.unit === 'pts' ? absolute.format(row.price) + ' pts' : new Intl.NumberFormat('pt-BR', {style:'currency',currency:row.unit}).format(row.price)}
                    <small data-direction={row.change === null ? undefined : Math.sign(row.change)}>{row.change === null ? 'Variação indisponível' : signed.format(row.change) + '%'}</small></dd>
            </div>)}</dl>
            <small>Fonte: Yahoo Finance · Horários de Brasília · Variação frente ao fechamento anterior.</small>
        </>}
    </section>;
}
