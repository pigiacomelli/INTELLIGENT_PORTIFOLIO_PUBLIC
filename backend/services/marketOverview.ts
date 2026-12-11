import YahooFinance from 'yahoo-finance2';

const yahoo = new YahooFinance();
const benchmarks = [
    { symbol: '^BVSP', name: 'Ibovespa', unit: 'pts' },
    { symbol: 'USDBRL=X', name: 'Dólar', unit: 'BRL' },
    { symbol: '^GSPC', name: 'S&P 500', unit: 'pts' },
    { symbol: 'BTC-USD', name: 'Bitcoin', unit: 'USD' }
];

type ProviderQuote = {
    symbol: string;
    regularMarketPrice?: number;
    regularMarketChangePercent?: number;
    regularMarketTime?: Date;
};

export function overviewRows(quotes: ProviderQuote[]) {
    return benchmarks.map(benchmark => {
        const quote = quotes.find(q => q.symbol === benchmark.symbol ||
            (benchmark.symbol === 'USDBRL=X' && q.symbol === 'BRL=X'));
        const price = quote?.regularMarketPrice;
        const valid = typeof price === 'number' && Number.isFinite(price) && price > 0;
        const date = quote?.regularMarketTime;
        return {
            ...benchmark,
            price: valid ? price : null,
            change: valid && Number.isFinite(quote?.regularMarketChangePercent) ? quote!.regularMarketChangePercent! : null,
            asOf: valid && date instanceof Date && Number.isFinite(date.getTime()) ? date.toISOString() : null
        };
    });
}

type Snapshot = { rows: ReturnType<typeof overviewRows>; stale: boolean };
let last: Snapshot | undefined;
let retryAt = 0;
let pending: Promise<Snapshot> | undefined;

async function refresh(): Promise<Snapshot> {
    try {
        const quotes = await yahoo.quote(benchmarks.map(b => b.symbol), {}, { fetchOptions: { signal: AbortSignal.timeout(10000) } });
        const rows = overviewRows(quotes.filter(q => q.quoteType !== 'ECNQUOTE'));
        if (!rows.some(row => row.price !== null)) throw new Error('Sem cotações disponíveis');
        last = { rows, stale: false };
        retryAt = Date.now() + 5 * 60_000;
    } catch {
        retryAt = Date.now() + 30_000;
        if (!last) throw new Error('Cotações indisponíveis');
        last = { ...last, stale: true };
    }
    return last;
}

export async function getMarketOverview() {
    if (Date.now() < retryAt) {
        if (last) return last;
        throw new Error('Cotações indisponíveis');
    }
    pending ??= refresh().finally(() => { pending = undefined; });
    return pending;
}
