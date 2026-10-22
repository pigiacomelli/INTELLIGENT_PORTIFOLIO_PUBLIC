type CdiObservation = { data: string; valor: string };

export function compoundCdi(observations: CdiObservation[], from: string, to: string) {
    let factor = 1;
    let throughDate: string | null = null;
    for (const observation of observations) {
        const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(observation.data);
        if (!match) continue;
        const date = `${match[3]}-${match[2]}-${match[1]}`;
        const dailyRate = Number(observation.valor.replace(',', '.'));
        if (date <= from || date > to || !Number.isFinite(dailyRate)) continue;
        factor *= 1 + dailyRate / 100;
        if (throughDate === null || date.localeCompare(throughDate) > 0) throughDate = date;
    }
    return throughDate ? { returnPercent: (factor - 1) * 100, throughDate } : null;
}

export async function getCdiBenchmark(from: string, to: string) {
    const url = new URL('https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados');
    url.searchParams.set('formato', 'json');
    url.searchParams.set('dataInicial', `${from.slice(8, 10)}/${from.slice(5, 7)}/${from.slice(0, 4)}`);
    url.searchParams.set('dataFinal', `${to.slice(8, 10)}/${to.slice(5, 7)}/${to.slice(0, 4)}`);
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(`BCB HTTP ${response.status}`);
    const observations = await response.json();
    if (!Array.isArray(observations)) throw new Error('Resposta CDI inválida');
    return compoundCdi(observations, from, to);
}
