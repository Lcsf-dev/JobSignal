// O navegador começa aqui. O Angular cria a aplicação dentro da marca js-aplicacao de inicio.html.
import { bootstrapApplication } from '@angular/platform-browser';
import { configuracao } from './aplicacao/configuracao';
import { Aplicacao } from './aplicacao/aplicacao';

// O Angular procura a tag js-aplicacao em inicio.html e cria nela o componente principal.
bootstrapApplication(Aplicacao, configuracao).catch((erro) => console.error(erro));
