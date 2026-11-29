import type { SupportedLanguage, TranslationKey } from "../types";

/**
 * Exam settings shell / basic-tab copy (not in slim generated catalog).
 * Keep language set aligned with Weave Review.
 */
export const examSettingsUiOverrides: Record<SupportedLanguage, TranslationKey> = {
	"zh-CN": {
		examSettings: {
			tabs: {
				basic: "基础",
				license: "授权",
				about: "关于",
			},
			prefs: {
				title: "界面偏好",
				language: {
					label: "界面语言",
					followObsidian: "跟随 Obsidian",
				},
			},
			examData: {
				title: "考试数据",
				description:
					"旧 .qbank 可手动迁移为 Markdown，确认无误后再删除旧文件。浏览与选题请用左侧「md文件试题源」；需要直接开考可用命令「解析并开始考试」。",
				migrate: {
					name: "迁移 .qbank",
					desc: "打开迁移面板：扫描库内 .qbank / .qbank.bak，勾选后可迁移为 Markdown，或删除已迁移的旧文件。迁移本身不会自动删除旧文件。",
					open: "打开迁移面板",
				},
				outputFolder: {
					name: "迁移输出文件夹",
					desc: ".qbank → Markdown 的默认写入位置。浏览试题请点左侧「md文件试题源」。",
				},
			},
			parsePreview: {
				title: "试题解析预览示例",
				description:
					"题面写在库内 Markdown。推荐用独占一行的 <-> 分题；题干与解析之间用 ---div---。支持选择题、输入式挖空、简答。复制下方示例到笔记后，可用「解析并开始考试」验证。",
				copy: "复制全部示例",
				copying: "复制中…",
				copied: "已复制试题解析示例",
				copyFailed: "复制失败，请手动选中示例文本",
			},
		},
	},
	"en-US": {
		examSettings: {
			tabs: {
				basic: "Basic",
				license: "License",
				about: "About",
			},
			prefs: {
				title: "Interface",
				language: {
					label: "Language",
					followObsidian: "Follow Obsidian",
				},
			},
			examData: {
				title: "Exam data",
				description:
					"Migrate legacy .qbank files to Markdown, then delete old files after verifying. Browse questions via “md exam sources”; use “Parse and start exam” to begin a session.",
				migrate: {
					name: "Migrate .qbank",
					desc: "Open the migration panel: scan .qbank / .qbank.bak, then migrate or trash selected files. Migration itself never deletes old files.",
					open: "Open migration panel",
				},
				outputFolder: {
					name: "Migration output folder",
					desc: "Default write path for .qbank → Markdown. Browse questions via “md exam sources” on the left.",
				},
			},
			parsePreview: {
				title: "Question format examples",
				description:
					"Questions live in vault Markdown. Prefer a standalone <-> line between cards; use ---div--- between stem and explanation. Supports choice, input cloze, and short answer. Copy the sample below into a note and try “Parse and start exam”.",
				copy: "Copy all examples",
				copying: "Copying…",
				copied: "Example copied",
				copyFailed: "Copy failed — select the sample text manually",
			},
		},
	},
	"es-ES": {
		examSettings: {
			tabs: {
				basic: "Básico",
				license: "Licencia",
				about: "Acerca de",
			},
			prefs: {
				title: "Interfaz",
				language: {
					label: "Idioma",
					followObsidian: "Seguir Obsidian",
				},
			},
			examData: {
				title: "Datos de examen",
				description:
					"Puede migrar .qbank antiguos a Markdown y borrar los archivos viejos tras verificar. Explore con «fuentes md»; use «Analizar y empezar examen» para iniciar.",
				migrate: {
					name: "Migrar .qbank",
					desc: "Abra el panel: escanea .qbank / .qbank.bak, migra o elimina los seleccionados. La migración no borra archivos antiguos.",
					open: "Abrir panel de migración",
				},
				outputFolder: {
					name: "Carpeta de salida",
					desc: "Ruta por defecto para .qbank → Markdown. Explore preguntas con «fuentes md».",
				},
			},
			parsePreview: {
				title: "Ejemplos de formato",
				description:
					"Las preguntas viven en Markdown del vault. Use <-> entre tarjetas y ---div--- entre enunciado y explicación. Admite opción múltiple, cloze de entrada y respuesta corta. Copie el ejemplo y pruebe «Analizar y empezar examen».",
				copy: "Copiar todos los ejemplos",
				copying: "Copiando…",
				copied: "Ejemplo copiado",
				copyFailed: "Error al copiar — seleccione el texto manualmente",
			},
		},
	},
	"ru-RU": {
		examSettings: {
			tabs: {
				basic: "Основное",
				license: "Лицензия",
				about: "О плагине",
			},
			prefs: {
				title: "Интерфейс",
				language: {
					label: "Язык",
					followObsidian: "Как в Obsidian",
				},
			},
			examData: {
				title: "Данные экзамена",
				description:
					"Старые .qbank можно перенести в Markdown и удалить после проверки. Просмотр — через «md источники»; старт — «Разобрать и начать экзамен».",
				migrate: {
					name: "Миграция .qbank",
					desc: "Открыть панель: сканирует .qbank / .qbank.bak, переносит или удаляет выбранные. Миграция сама файлы не удаляет.",
					open: "Открыть панель миграции",
				},
				outputFolder: {
					name: "Папка вывода",
					desc: "Путь по умолчанию для .qbank → Markdown. Просмотр — через «md источники».",
				},
			},
			parsePreview: {
				title: "Примеры формата вопросов",
				description:
					"Вопросы хранятся в Markdown хранилища. Разделяйте карточки строкой <->, а условие и разбор — ---div---. Поддерживаются выбор, ввод cloze и краткий ответ. Скопируйте пример и попробуйте «Разобрать и начать экзамен».",
				copy: "Скопировать все примеры",
				copying: "Копирование…",
				copied: "Пример скопирован",
				copyFailed: "Не удалось скопировать — выделите текст вручную",
			},
		},
	},
	"ja-JP": {
		examSettings: {
			tabs: {
				basic: "基本",
				license: "ライセンス",
				about: "情報",
			},
			prefs: {
				title: "表示",
				language: {
					label: "言語",
					followObsidian: "Obsidian に合わせる",
				},
			},
			examData: {
				title: "試験データ",
				description:
					"旧 .qbank を Markdown に移行し、確認後に古いファイルを削除できます。閲覧は「md 試験ソース」、開始は「解析して試験を開始」を使います。",
				migrate: {
					name: ".qbank を移行",
					desc: "移行パネルを開き、.qbank / .qbank.bak をスキャンして移行または削除します。移行自体は旧ファイルを削除しません。",
					open: "移行パネルを開く",
				},
				outputFolder: {
					name: "移行の出力フォルダ",
					desc: ".qbank → Markdown の既定の書き込み先。問題の閲覧は左側の「md 試験ソース」から。",
				},
			},
			parsePreview: {
				title: "問題フォーマット例",
				description:
					"問題は Vault の Markdown に書きます。カード区切りは単独行の <->、設問と解説は ---div---。選択・入力穴埋め・記述に対応。下の例をノートに貼り、「解析して試験を開始」で確認できます。",
				copy: "例をすべてコピー",
				copying: "コピー中…",
				copied: "例をコピーしました",
				copyFailed: "コピーに失敗しました。テキストを手動で選択してください",
			},
		},
	},
	"ko-KR": {
		examSettings: {
			tabs: {
				basic: "기본",
				license: "라이선스",
				about: "정보",
			},
			prefs: {
				title: "인터페이스",
				language: {
					label: "언어",
					followObsidian: "Obsidian 따르기",
				},
			},
			examData: {
				title: "시험 데이터",
				description:
					"기존 .qbank 를 Markdown 으로 마이그레이션한 뒤, 확인 후 오래된 파일을 삭제할 수 있습니다. 탐색은 「md 시험 소스」, 시작은 「분석 후 시험 시작」을 사용하세요.",
				migrate: {
					name: ".qbank 마이그레이션",
					desc: "마이그레이션 패널을 열어 .qbank / .qbank.bak 를 스캔한 뒤 이전하거나 삭제합니다. 마이그레이션 자체는 옛 파일을 삭제하지 않습니다.",
					open: "마이그레이션 패널 열기",
				},
				outputFolder: {
					name: "마이그레이션 출력 폴더",
					desc: ".qbank → Markdown 기본 저장 경로. 문제 탐색은 왼쪽 「md 시험 소스」를 사용하세요.",
				},
			},
			parsePreview: {
				title: "문제 형식 예시",
				description:
					"문제는 Vault Markdown 에 작성합니다. 카드는 단독 줄 <-> 로, 문제와 해설은 ---div--- 로 구분합니다. 객관식·입력형 빈칸·단답형을 지원합니다. 아래 예시를 노트에 붙여 「분석 후 시험 시작」으로 확인하세요.",
				copy: "예시 모두 복사",
				copying: "복사 중…",
				copied: "예시를 복사했습니다",
				copyFailed: "복사 실패 — 텍스트를 직접 선택하세요",
			},
		},
	},
};
