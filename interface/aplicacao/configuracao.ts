// Os provedores registrados aqui ficam disponíveis em todas as páginas da aplicação.
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';

export const configuracao: ApplicationConfig = {
  // Encaminha ao Angular os erros globais do navegador que escaparem do tratamento local.
  providers: [provideBrowserGlobalErrorListeners()],
};
