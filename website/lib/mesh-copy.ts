import type { Locale } from './locales'

export type MeshCopy = {
  task: string
  lead: string
  code: string
  review: string
  result: string
  description: string
  pause: string
  play: string
}

export const meshCopy: Record<Locale, MeshCopy> = {
  en: {
    task: 'Task', lead: 'Supervisor', code: 'Developer', review: 'Reviewer', result: 'Result',
    description: 'Example team. Codex delegates a task to DeepSeek, sends the changes to Claude Code for review and returns the result',
    pause: 'Pause animation', play: 'Play animation',
  },
  ru: {
    task: 'Задача', lead: 'Координатор', code: 'Разработка', review: 'Ревью', result: 'Результат',
    description: 'Пример команды. Codex поручает задачу DeepSeek, передаёт изменения на проверку Claude Code и возвращает результат',
    pause: 'Остановить анимацию', play: 'Включить анимацию',
  },
  de: {
    task: 'Aufgabe', lead: 'Koordination', code: 'Entwicklung', review: 'Prüfung', result: 'Ergebnis',
    description: 'Beispielteam. Codex delegiert eine Aufgabe an DeepSeek, lässt die Änderungen von Claude Code prüfen und liefert das Ergebnis',
    pause: 'Animation anhalten', play: 'Animation starten',
  },
  es: {
    task: 'Tarea', lead: 'Coordinación', code: 'Desarrollo', review: 'Revisión', result: 'Resultado',
    description: 'Equipo de ejemplo. Codex asigna una tarea a DeepSeek, envía los cambios a Claude Code para su revisión y devuelve el resultado',
    pause: 'Pausar animación', play: 'Reproducir animación',
  },
  'pt-BR': {
    task: 'Tarefa', lead: 'Coordenação', code: 'Desenvolvimento', review: 'Revisão', result: 'Resultado',
    description: 'Exemplo de equipe. O Codex delega uma tarefa ao DeepSeek, envia as alterações ao Claude Code para revisão e devolve o resultado',
    pause: 'Pausar animação', play: 'Iniciar animação',
  },
  ja: {
    task: 'タスク', lead: '進行管理', code: '開発', review: 'レビュー', result: '結果',
    description: 'チームの例。Codex が DeepSeek にタスクを割り当て、Claude Code に変更のレビューを依頼し、結果を返します',
    pause: 'アニメーションを停止', play: 'アニメーションを再生',
  },
  'zh-CN': {
    task: '任务', lead: '协调', code: '开发', review: '审查', result: '结果',
    description: '团队示例。Codex 将任务分配给 DeepSeek，把更改交给 Claude Code 审查并返回结果',
    pause: '暂停动画', play: '播放动画',
  },
}
