// A APInfo exige um navegador. A reserva no banco também vale para outras instâncias do servidor.
const intervaloBrowserRunMs = 12_000;
// As tarefas usam o mesmo registro no banco para respeitar o intervalo entre chamadas ao navegador.
export async function reservarChamadaBrowserRun(db: D1Database): Promise<void> {
  for (;;) {
    const agora = Date.now();
    // A atualização condicional decide qual tarefa pode usar o próximo horário disponível.
    const reserva = await db
      .prepare(
        'UPDATE browser_run_rate_limit SET proxima_chamada_em = ? WHERE id = 1 AND proxima_chamada_em <= ?',
      )
      .bind(agora + intervaloBrowserRunMs, agora)
      .run();
    if (reserva.meta.changes > 0) return;

    // Se outra tarefa fez a reserva, lemos o horário liberado antes de tentar de novo.
    const limite = await db
      .prepare('SELECT proxima_chamada_em FROM browser_run_rate_limit WHERE id = 1')
      .first<{ proxima_chamada_em: number }>();
    if (!limite)
      throw new Error('Limitador do Browser Run ausente. Aplique as migrações do JobSignal.');
    await new Promise((resolver) =>
      setTimeout(resolver, Math.max(100, limite.proxima_chamada_em - Date.now())),
    );
  }
}
