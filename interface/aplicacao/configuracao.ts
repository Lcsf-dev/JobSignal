// Os provedores registrados aqui ficam disponíveis em todas as páginas da aplicação.
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';

export const configuracao: ApplicationConfig = {
  providers: [provideBrowserGlobalErrorListeners()],
};
