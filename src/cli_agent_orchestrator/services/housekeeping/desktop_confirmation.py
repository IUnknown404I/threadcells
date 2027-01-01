"""Single-action consent on the interactive desktop, with no operator session."""

import sys
from threading import Lock
from typing import Any

_prompt = Lock()


_LANGUAGES = ("en", "ru", "de", "es", "pt", "zh", "ja")


def _message(locale: str, values: dict[str, Any] | None, plan_id: str | None) -> str:
    from ..housekeeping_service import plan_housekeeping_serialized
    from .windows import validate

    language = locale[:2].lower()
    index = _LANGUAGES.index(language) if language in _LANGUAGES else 0

    def t(*choices: str) -> str:
        return choices[index]

    trees = t(
        "Worktrees",
        "Рабочие деревья",
        "Arbeitsbäume",
        "Árboles de trabajo",
        "Árvores de trabalho",
        "工作树",
        "作業ツリー",
    )
    if values is not None:
        settings = validate(values)
        schedule = settings["schedule"]
        lines = [
            t(
                "Save maintenance rules?",
                "Сохранить правила обслуживания?",
                "Wartungsregeln speichern?",
                "¿Guardar las reglas de mantenimiento?",
                "Salvar regras de manutenção?",
                "保存维护规则？",
                "メンテナンス設定を保存しますか？",
            )
        ]
        if schedule["enabled"] == "on":
            lines.append(
                t(
                    "Automatic cleanup",
                    "Автоочистка",
                    "Automatische Bereinigung",
                    "Limpieza automática",
                    "Limpeza automática",
                    "自动清理",
                    "自動クリーンアップ",
                )
                + " · "
                + schedule["frequent"]
            )
            lines.append(
                t(
                    "Cleanup may begin within one minute",
                    "Первый запуск возможен в течение минуты",
                    "Start innerhalb einer Minute möglich",
                    "Puede iniciarse en un minuto",
                    "Pode começar em um minuto",
                    "可能在一分钟内开始",
                    "1 分以内に開始することがあります",
                )
            )
        else:
            lines.append(
                t(
                    "Automatic cleanup disabled",
                    "Автоочистка выключена",
                    "Automatische Bereinigung aus",
                    "Limpieza automática desactivada",
                    "Limpeza automática desativada",
                    "自动清理已关闭",
                    "自動クリーンアップは無効です",
                )
            )
        labels = {
            "logs": t("Logs", "Журналы", "Protokolle", "Registros", "Logs", "日志", "ログ"),
            "worktrees": trees,
            "ephemeral": t(
                "Temporary files",
                "Временные файлы",
                "Temporäre Dateien",
                "Archivos temporales",
                "Arquivos temporários",
                "临时文件",
                "一時ファイル",
            ),
        }
        for key, label in labels.items():
            rule = settings["policy"][key]
            retention = (
                str(rule["retain_minutes"])
                + " "
                + t("min", "мин", "Min.", "min", "min", "分钟", "分")
                if rule["enabled"]
                else t("off", "выкл", "aus", "no", "não", "关", "オフ")
            )
            lines.append(f"{label} · {retention}")
    else:
        plan = plan_housekeeping_serialized(mode="frequent")
        if plan_id != plan.plan_id:
            raise RuntimeError("HOUSEKEEPING_PLAN_CHANGED")
        files = t("Files", "Файлы", "Dateien", "Archivos", "Arquivos", "文件", "ファイル")
        tree_count = sum(item.action == "retire" for item in plan.candidates)
        file_count = sum(item.action == "delete" for item in plan.candidates)
        lines = [
            t(
                "Run ThreadCells cleanup?",
                "Выполнить очистку ThreadCells?",
                "ThreadCells bereinigen?",
                "¿Limpiar ThreadCells?",
                "Executar limpeza do ThreadCells?",
                "执行 ThreadCells 清理？",
                "ThreadCells のクリーンアップを実行しますか？",
            ),
            f"{files} · {file_count}   {trees} · {tree_count}",
            f"≈ {plan.reclaimable_bytes/1048576:.2f} MiB",
        ]
    lines.extend(
        [
            "",
            t(
                "Only allow this if you requested it in ThreadCells",
                "Подтвердите, только если сами запросили это действие",
                "Nur selbst angeforderte Aktionen bestätigen",
                "Confirma solo si lo solicitaste en ThreadCells",
                "Confirme apenas se você solicitou esta ação",
                "仅在您本人请求此操作时确认",
                "自分で依頼した操作のみ許可してください",
            ),
        ]
    )
    return "\n".join(lines)


def confirm(
    *, locale: str, values: dict[str, Any] | None = None, plan_id: str | None = None
) -> bool:
    from ..provider_connections import desktop_confirmation

    if sys.platform != "win32" or not desktop_confirmation() or not _prompt.acquire(blocking=False):
        return False
    import ctypes

    try:
        message = _message(locale, values, plan_id)
        return bool(
            ctypes.windll.user32.MessageBoxTimeoutW(
                None, message, "ThreadCells", 0x4 | 0x20 | 0x100 | 0x10000, 0, 90000
            )
            == 6
        )
    finally:
        _prompt.release()
