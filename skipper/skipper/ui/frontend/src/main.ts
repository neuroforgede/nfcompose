import type { User } from './types.js';
import './components/shell.js';
import { ApiClient } from './apiClient.js';
import { AppStore } from './appStore.js';
import { Orchestrator } from './orchestrator.js';

const application = new Orchestrator(new AppStore(), new ApiClient());
const session = document.getElementById('nf-session')!;
application.init(JSON.parse(session.textContent!) as User);
