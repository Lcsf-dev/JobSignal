import { identificarCaracteristicas } from '../classificacao/perfil.ts';
import type { Configuracao } from '../ambiente.ts';
import { classificar, type TipoVaga, type VagaColetada } from '../classificacao/classificador.ts';

// Filtros de seleção e acompanhamento pertencem ao usuário. Ao reencontrar uma
// vaga, atualizamos apenas os dados do anúncio, sem apagar interesse ou candidatura.
export async function gravarVagas(
  banco: D1Database,
  fonte: number,
  vagas: VagaColetada[],
  configuracao: Configuracao,
  listaCompleta: boolean,
) {
  // As preferências foram gravadas em texto JSON e precisam voltar a ser listas e objetos.
  const tipos = JSON.parse(configuracao.tipos) as TipoVaga[];
  // O Map conserva uma entrada por identificador para não contar o mesmo anúncio duas vezes na coleta.
  const unicas = new Map(vagas.map((vaga) => [vaga.idExterno, vaga]));
  const perfil = JSON.parse(configuracao.perfil);
  const registros = [...unicas.values()].map((vaga) => {
    // Extraímos modalidade, jornada e estados uma única vez e passamos o resultado ao classificador.
    const caracteristicas = identificarCaracteristicas(vaga);
    const resultado = classificar(
      vaga,
      tipos,
      { incluirPcd: !!configuracao.incluir_pcd, incluirMulheres: !!configuracao.incluir_mulheres },
      perfil,
      caracteristicas,
    );
    return { ...vaga, ...caracteristicas, ...resultado };
  });
  // Cada lote é uma transação. A primeira operação identifica as inclusões reais.
  // A segunda atualiza apenas registros já conhecidos, inclusive se voltaram a abrir.
  let novas = 0;
  // Dividimos uma lista grande em lotes para limitar o número de comandos por chamada.
  for (let inicio = 0; inicio < registros.length; inicio += 50) {
    const lote = registros.slice(inicio, inicio + 50);
    // Cada vaga produz dois comandos. O primeiro tenta criar o registro e o segundo atualiza os dados.
    const comandos = lote.flatMap((vaga) => [
      banco
        .prepare(
          `INSERT INTO vagas
 (fonte_id,id_externo,titulo,empresa,url,localidade,tipo,classificacao,motivo,publicada_em,marcadores)
 VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(fonte_id,id_externo) DO NOTHING`,
        )
        .bind(
          fonte,
          vaga.idExterno,
          vaga.titulo,
          vaga.empresa,
          vaga.url,
          vaga.localidade,
          vaga.tipo,
          vaga.classificacao,
          vaga.motivo,
          vaga.publicadaEm ?? null,
          vaga.marcadores.join(','),
        ),
      // Quando a vaga reaparece, atualizamos os dados coletados sem apagar as ações da pessoa.
      banco
        .prepare(
          `UPDATE vagas SET modalidade=?,noturna=?,estados=?,titulo=?,empresa=?,url=?,localidade=?,publicada_em=COALESCE(?,publicada_em),
 tipo=?,classificacao=?,motivo=?,marcadores=?,ultima_confirmacao=CURRENT_TIMESTAMP,ausencias=0,encerrada_em=NULL
 WHERE fonte_id=? AND id_externo=?`,
        )
        .bind(
          vaga.modalidade,
          Number(vaga.noturna),
          vaga.ufs.join(','),
          vaga.titulo,
          vaga.empresa,
          vaga.url,
          vaga.localidade,
          vaga.publicadaEm ?? null,
          vaga.tipo,
          vaga.classificacao,
          vaga.motivo,
          vaga.marcadores.join(','),
          fonte,
          vaga.idExterno,
        ),
    ]);
    const resultados = await banco.batch(comandos);
    // Em cada par, só o comando de índice par é uma tentativa de inclusão e pode contar como vaga nova.
    novas += resultados.reduce(
      (soma, item, indice) => soma + (indice % 2 === 0 ? item.meta.changes : 0),
      0,
    );
  }
  // Listagens parciais e consultas com erro nunca devem encerrar oportunidades.
  if (listaCompleta) {
    // Uma primeira ausência fica registrada. A segunda consecutiva marca o encerramento da vaga.
    await banco
      .prepare(
        `UPDATE vagas SET ausencias=ausencias+1,
 encerrada_em=CASE WHEN ausencias>=1 THEN CURRENT_TIMESTAMP ELSE NULL END
 WHERE fonte_id=? AND encerrada_em IS NULL AND id_externo NOT IN (SELECT value FROM json_each(?))`,
      )
      .bind(fonte, JSON.stringify([...unicas.keys()]))
      .run();
  }
  // A fila recebe duas medidas distintas, o total de anúncios únicos lidos e quantos eram novos.
  return { novas, lidas: registros.length };
}
