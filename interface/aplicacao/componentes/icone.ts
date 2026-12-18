import { Component, input } from '@angular/core';
// Desenhos vetoriais locais. O nome acessível pertence ao botão que os contém.
@Component({
  selector: 'js-icone',
  // O atributo d do caminho SVG recebe as instruções de desenho associadas ao nome escolhido.
  template:
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path [attr.d]="desenhos[nome()]"/></svg>',
})
export class Icone {
  // A página informa o nome do ícone ao usar a tag js-icone.
  nome = input.required<string>();
  // Cada chave corresponde a um desenho. As letras e coordenadas definem linhas e curvas.
  desenhos: Record<string, string> = {
    painel: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    vagas: 'M3 7h18v14H3z M8 7V4h8v3 M3 12q9 5 18 0 M12 13v3',
    fontes: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M2 12h20M12 2q-9 10 0 20q9-10 0-20',
    pendentes: 'M9 2h6M9 22h6M5 2h14c0 6-5 7-5 10s5 4 5 10H5c0-6 5-7 5-10S5 8 5 2Z',
    descartadas: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M5 5l14 14',
    historico_vagas: 'M3 4h18v5H3zM5 9v11h14V9M10 13h4',
    historico: 'M3 5v5h5M3 10a9 9 0 1 1 1 7M12 7v6l4 2',
    ajustes: 'M3 6h5m4 0h9M3 12h12m4 0h2M3 18h3m4 0h11M8 4h4v4H8zM15 10h4v4h-4zM6 16h4v4H6z',
    interesse: 'M6 3h12v18l-6-4-6 4z',
    candidatura: 'M3 10l18-7-7 18-3-8zM11 13L21 3',
    atualizar: 'M21 4v6h-6M3 20v-6h6M21 10A9 9 0 0 0 4 8M3 14a9 9 0 0 0 17 2',
    busca: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
    mais: 'M3 6h18M3 12h18M3 18h18',
    sair: 'M10 3H4v18h6M10 12h11m-5-5 5 5-5 5',
    seta: 'M4 12h16m-6-6 6 6-6 6',
    abrir: 'M6 18 18 6M6 6h12v12',
    fechar: 'M5 5l14 14M5 19 19 5',
    relogio: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  };
}
