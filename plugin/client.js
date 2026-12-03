/**
 * dsh-replay — Client half (canvas view, v3).
 *
 * One turn = one user input → the complete agent process, drawn on an infinite
 * canvas: you → agent → tool group → agent → … → final answer. Long turns wrap
 * into rows (serpentine), tool calls collapse into one group card per round, and
 * a key-point navigator plus a mini-map keep the whole turn reachable. A
 * "detailed view" toggle still exposes the raw event list for developers.
 *
 * Read-only: reads the Host `replayGraph` projection; pan/zoom/play state lives
 * in React memory.
 */

window.__ModuleLoader__.load({
  id: 'dsh-replay',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'dsh-replay'

    /**
     * Pointer targets that must not start a canvas pan. Cards and floating
     * controls inside the stage handle their own clicks; without this the
     * stage's pointerdown would call preventDefault()/setPointerCapture(),
     * and the trailing click never reaches the control (the "从这里续跑"
     * button appeared dead).
     */
    const PAN_IGNORE_SELECTOR = [
      '[data-card="true"]',
      '.dshr-phase-card',
      '.dshr-continue-float',
      '.dshr-minimap',
      '.dshr-keynav',
      '.dshr-panel',
      '.dshr-detail-overlay',
      '.dshr-mini-btn',
    ].join(', ')

    function shouldIgnorePan(target) {
      return Boolean(target && typeof target.closest === 'function' && target.closest(PAN_IGNORE_SELECTOR))
    }

    /* ------------------------------------------------------------------ i18n */

    const DICT = {
      en: {
        'view.label': 'Replay',
        'head.title': 'Replay',
        'head.sub': 'One input, one canvas: everything the agent did, simplified.',
        'head.hint': 'Switch conversations from the left sidebar.',
        'head.history': 'Conversation inputs',
        'head.truncated': 'Older inputs folded',
        'head.truncated.title': 'Only the newest events are kept because the session exceeded the node cap',
        'turnbar.expand': 'Expand',
        'turn.search': 'Search inputs…',
        'turn.searchClear': 'Clear search',
        'turn.latest': 'Latest',
        'turn.allInputs': 'All inputs',
        'turn.noMatches': 'No matching inputs',
        'turn.position': '{current} / {total}',
        'turn.today': 'Today',
        'turn.yesterday': 'Yesterday',
        'turn.justNow': 'just now',
        'turn.minutesAgo': '{n}m ago',
        'turn.hoursAgo': '{n}h ago',
        'turn.filter.all': 'All',
        'turn.filter.recent': 'Recent 20',
        'turn.filter.errors': 'Errors',
        'turn.filter.files': 'Changed files',
        'turn.filter.parallel': 'Parallel',
        'turn.badge.files': 'files changed',
        'turn.badge.errors': 'errors',
        'turn.badge.parallel': 'parallel calls',
        'turn.drawerHint': 'Click to jump to this input',
        'turn.closeDrawer': 'Close history',
        'turn.timeline': 'Input timeline',
        'files.panelTitle': 'Files changed in this input',
        'files.open': 'View the file changes of this input',
        'files.none': 'No file changes in this input',
        'files.jumpHint': 'Jump to the first phase with this change',
        'files.total': 'Total',
        'files.times': '{n}×',
        'turnbar.collapse': 'Collapse',
        'turnbar.resize': 'Drag to resize the input history',
        'ctrl.play': 'Play',
        'ctrl.stop': 'Stop',
        'ctrl.speed': 'Playback speed',
        'ctrl.speedHint': 'Playback speed (accelerated by default; click to change)',
        'ctrl.fit': 'Fit',
        'ctrl.zoomIn': 'Zoom in',
        'ctrl.zoomOut': 'Zoom out',
        'ctrl.prevTurn': 'Previous input',
        'ctrl.nextTurn': 'Next input',
        'ctrl.detailed': 'Detailed view',
        'ctrl.simplified': 'Simplified view',
        'turn.chip': 'Input',
        'turn.status.running': 'in progress',
        'turn.status.ok': 'done',
        'turn.status.error': 'failed',
        'turn.status.aborted': 'stopped',
        'card.you': 'You',
        'card.agent': 'Agent',
        'card.answer': 'Answer',
        'card.step': 'Step',
        'card.order': 'Execution order',
        'card.parallel': '{n} in parallel',
        'phase.parallelPeak': 'max {n} parallel',
        'loop.label': 'Agent loop · {n} rounds',
        'card.singleTool': 'Tool',
        'card.toolsGroup': 'Tool group',
        'phase.badge': 'Phase',
        'phase.read': 'Read & understand',
        'phase.edit': 'Edit',
        'phase.command': 'Run & verify',
        'phase.web': 'Web research',
        'phase.agent': 'Delegate',
        'phase.talk': 'Plan & explain',
        'phase.other': 'Progress',
        'phase.merge': 'Merge into previous',
        'phase.split': 'Split',
        'phase.open': 'Open',
        'phase.openSteps': 'View details',
        'phase.inspect': 'Details',
        'phase.detailTitle': 'Phase title',
        'phase.range': 'Step range',
        'phase.operations': 'Operations',
        'phase.dragHint': 'Drag the card onto a neighbour to merge',
        'phase.merged': 'Merged',
        'phase.splitDone': 'Split',
        'toast.merged': 'Two phases merged',
        'toast.split': 'Phase split',
        'assistant.reply': 'Reply',
        'ctrl.resetView': 'Reset view',
        'ctrl.restoreDefaults': 'Restore defaults',
        'panel.drag': 'Drag panel',
        'phase.reset': 'Reset phases',
        'phase.stepsRange': 'steps',
        'phase.hint': 'Click to inspect, drag onto a neighbour to merge',
        'nav.back': 'Overview',
        'nav.location': 'Location',
        'nav.phaseStart': 'Jump back to the start of this phase',
        'nav.phaseBack': 'Back to the phase overview',
        'health.steps': 'steps',
        'health.time': 'took',
        'health.errors': 'failures',
        'health.files': 'files',
        'ai.button': 'AI titles',
        'ai.loading': 'Labeling…',
        'ai.failed': 'AI titles failed',
        'ai.unavailable': 'The command bridge is unavailable in this build',
        'card.toolsUnit': 'operations',
        'card.plusMore': 'more',
        'card.aborted': 'Stopped',
        'card.failed': 'Failed',
        'card.terminal.aborted': 'This input was stopped before a final reply.',
        'card.terminal.error': 'This input failed before a final reply.',
        'card.terminal.running': 'Waiting for the final reply…',
        'card.emptyAnswer': '(no final reply)',
        'card.aborted': '已停止',
        'card.failed': '失败',
        'card.terminal.aborted': '本轮在生成最终回复前被停止。',
        'card.terminal.error': '本轮执行失败，没有产生最终回复。',
        'card.terminal.running': '等待最终回复…',
        'card.emptyAnswer': '（没有最终回复）',
        'card.noReply': 'No reply was produced for this input.',
        'card.noDetail': 'No extra details.',
        'tool.arguments': 'Arguments',
        'file.changed': 'files changed',
        'file.op.write': 'wrote',
        'file.op.create': 'created',
        'file.op.modify': 'modified',
        'file.op.delete': 'deleted',
        'run.title.turn': 'Continue from this Turn (sandbox)',
        'run.continueHere': 'Continue from here',
        'run.continue': 'Continue',
        'run.continueShort': 'Resume',
        'run.start.turn': 'Continue from this Turn',
        'run.target': 'Branch point',
        'run.targetValue': 'Trace {trace} · Turn {turn}',
        'run.traceShort': 'Trace',
        'run.turnShort': 'Turn',
        'run.noTarget': 'Pick a Turn card first',
        'run.approx': 'The branch is seeded with all steps up to this Turn; the continuation is sent as a new Trace (not the same Trace), with the same context.',
        'run.open': 'Continue',
        'run.title': 'Continue in sandbox',
        'run.close': 'Close',
        'run.turn': 'Target turn',
        'run.mode': 'Mode',
        'run.mode.regenerate': 'Regenerate this turn',
        'run.mode.insert': 'Insert a new message',
        'run.provider': 'Provider',
        'run.model': 'Model',
        'run.effort': 'Reasoning effort',
        'run.message': 'Continuation instruction (required)',
        'run.messageHint': 'Tell the agent how to continue after this Turn (required)',
        'run.start': 'Continue in sandbox',
        'run.starting': 'Creating sandbox + branch…',
        'run.warn': 'This makes real model requests and runs tools in an isolated sandbox. The continuation is a NEW Trace seeded with the steps up to this Turn; network calls / pushes cannot be undone.',
        'run.status': 'Status',
        'run.branch': 'Branch session',
        'run.sandbox': 'Sandbox',
        'run.diff': 'Show diff',
        'run.adopt': 'Adopt selected',
        'run.adoptAll': 'Adopt all',
        'run.revert': 'Revert & remove sandbox',
        'run.cancel': 'Cancel run',
        'run.refresh': 'Refresh',
        'run.running': 'Running…',
        'run.files': 'Changed files',
        'run.selectAll': 'Select all',
        'run.none': 'No changed files',
        'run.noCommand': 'The command bridge is unavailable',
        'run.notice.adopted': 'Adopted {n} file(s); backups kept, you can revert',
        'run.notice.reverted': 'Reverted and removed the sandbox',
        'run.notice.cancelled': 'Cancel requested',
        'run.notice.drift': 'Workspace drifted in {n} file(s) since the run started',
        'run.drift': 'Check drift',
        'run.adoptHint': 'Tick the files to write back into the workspace',
        'run.rewind': 'Rewind to this turn',
        'run.rewindStart': 'Rewind to run start',
        'run.rewindArm': 'Click again to restore this run\'s baseline snapshot and re-execute',
        'run.rewindConfirm': 'Confirm rewind',
        'run.notice.rewound': 'Started a new run from this run\'s baseline snapshot',
        'run.restoredFrom': 'Restored from run',
        'run.sourceLogChanged': 'The source session changed while this run was active (source log fingerprint differs)',
        'run.history': 'Previous runs',
        'run.loadList': 'Reload list',
        'run.error': 'Run failed',
        'run.kind.added': 'added',
        'run.kind.modified': 'modified',
        'run.kind.deleted': 'deleted',
        'file.unknown': 'file',
        'file.narr.command': 'used a command to write {file} ({command})',
        'file.narr.delete': 'deleted {file}',
        'file.narr.create': 'created {file} with {lines} lines',
        'file.narr.createNoLines': 'created {file}',
        'file.narr.editBoth': 'changed {file}: +{added} lines, -{removed} lines',
        'file.narr.editAdded': 'changed {file}: +{added} lines',
        'file.narr.editRemoved': 'changed {file}: -{removed} lines',
        'file.narr.write': 'wrote {file} ({lines} lines)',
        'file.narr.generic': '{op} {file}',
        'file.narr.header.modify': 'changed {file}: ',
        'file.narr.header.write': 'wrote {file}: ',
        'file.narr.header.create': 'created {file}: ',
        'file.narr.addedSection': 'added the "{section}" section',
        'file.narr.removedSection': 'removed the "{section}" section',
        'file.narr.addedCode': 'added {names}',
        'file.narr.removedCode': 'removed {names}',
        'file.narr.addedStrings': 'added {n} strings',
        'file.narr.removedStrings': 'removed {n} strings',
        'file.narr.addedLines': 'added {n} lines',
        'file.narr.removedLines': 'removed {n} lines',
        'file.factSep': '; ',
        'file.nameJoin': ', ',
        'file.inferred': 'inferred from the command',
        'file.changedLines': 'lines changed',
        'file.writtenLines': 'lines written',
        'tool.result': 'Result',
        'tool.error': 'Error',
        'tool.duration': 'Took',
        'tool.status': 'Status',
        'assistant.reply': 'Reply',
        'assistant.thinking': 'Thought process',
        'assistant.usage': 'Usage',
        'user.input': 'Your input',
        'panel.close': 'Close',
        'panel.tools': 'Tools in this step',
        'panel.hidden': 'System prompt, injected context and request internals are hidden in this simplified view.',
        'empty.loading': 'Reading the recorded trace…',
        'empty.none': 'No conversation record yet.',
        'empty.turn': 'This input has no recorded agent process.',
        'brand.simplified': 'Simplified',
        'nav.start': 'Start',
        'nav.prev': 'Previous key point',
        'nav.next': 'Next key point',
        'nav.final': 'Answer',
        'nav.position': '{k} / {n}',
        'segment.label': 'Steps',
        'segment.prev': 'Previous segment',
        'segment.next': 'Next segment',
        'minimap.label': 'Turn overview',
        'detail.title': 'Event details',
        'detail.kind': 'Kind',
        'detail.status': 'Status',
        'detail.turn': 'Turn',
        'detail.step': 'Step',
        'detail.seq': 'Event seq',
        'detail.time': 'Time',
        'detail.preview': 'Preview',
        'detail.raw': 'Raw payload',
        'detail.empty': 'No events recorded for this input.',
        'kind.turn': 'Turn',
        'kind.step': 'Step',
        'kind.user': 'User input',
        'kind.context': 'Injected context',
        'kind.system': 'System prompt',
        'kind.developer': 'Tool change',
        'kind.assistant': 'Assistant',
        'kind.attempt': 'Failed attempt',
        'kind.toolCall': 'Tool call',
        'kind.toolResult': 'Tool result',
        'kind.request': 'Model request',
        'kind.model': 'Route / model',
        'kind.retry': 'Model retry',
        'kind.compaction': 'Context compaction',
        'kind.other': 'Event',
      },
      zh: {
        'view.label': '回放',
        'head.title': '回放',
        'head.sub': '一次输入，一张画布：看清 agent 都做了什么。',
        'head.hint': '在左侧切换会话即可查看其它对话。',
        'head.history': '本对话的输入记录',
        'head.truncated': '更早输入已折叠',
        'head.truncated.title': '会话节点超过上限，仅保留最近的事件',
        'turnbar.expand': '展开',
        'turn.search': '搜索输入…',
        'turn.searchClear': '清空搜索',
        'turn.latest': '最新',
        'turn.allInputs': '全部会话',
        'turn.noMatches': '没有匹配的输入',
        'turn.position': '{current} / {total}',
        'turn.today': '今天',
        'turn.yesterday': '昨天',
        'turn.justNow': '刚刚',
        'turn.minutesAgo': '{n} 分钟前',
        'turn.hoursAgo': '{n} 小时前',
        'turn.filter.all': '全部',
        'turn.filter.recent': '最近 20',
        'turn.filter.errors': '有失败',
        'turn.filter.files': '改过文件',
        'turn.filter.parallel': '有并行',
        'turn.badge.files': '文件改动',
        'turn.badge.errors': '失败',
        'turn.badge.parallel': '并行调用',
        'turn.drawerHint': '点击跳转到这次输入',
        'turn.closeDrawer': '关闭历史记录',
        'turn.timeline': '输入时间轴',
        'files.panelTitle': '本轮文件改动',
        'files.open': '查看本轮文件改动列表',
        'files.none': '本轮没有文件改动',
        'files.jumpHint': '点击跳到首次出现该改动的阶段',
        'files.total': '合计',
        'files.times': '{n} 次',
        'turnbar.collapse': '收起',
        'turnbar.resize': '按住拖动调整输入记录高度',
        'ctrl.play': '播放',
        'ctrl.stop': '停止',
        'ctrl.speed': '播放速度',
        'ctrl.speedHint': '播放速度（默认加速，点击切换 1×/2×/4×/8×）',
        'ctrl.fit': '适应画布',
        'ctrl.zoomIn': '放大',
        'ctrl.zoomOut': '缩小',
        'ctrl.prevTurn': '上一次输入',
        'ctrl.nextTurn': '下一次输入',
        'ctrl.detailed': '详细视图',
        'ctrl.simplified': '简化视图',
        'turn.chip': '第',
        'turn.status.running': '进行中',
        'turn.status.ok': '完成',
        'turn.status.error': '失败',
        'turn.status.aborted': '已停止',
        'card.you': '你',
        'card.agent': 'Agent',
        'card.answer': '最终答复',
        'card.step': '步骤',
        'card.order': '执行顺序',
        'card.parallel': '并行 ×{n}',
        'phase.parallelPeak': '最多并行 {n}',
        'loop.label': 'Agent 循环 · {n} 轮',
        'card.singleTool': '工具',
        'card.toolsGroup': '工具组',
        'phase.badge': '阶段',
        'phase.read': '阅读与理解',
        'phase.edit': '修改',
        'phase.command': '运行与验证',
        'phase.web': '联网查资料',
        'phase.agent': '调用子智能体',
        'phase.talk': '说明与规划',
        'phase.other': '推进实现',
        'phase.merge': '合并到上一段',
        'phase.split': '拆分',
        'phase.open': '展开',
        'phase.openSteps': '展开细节',
        'phase.inspect': '详情',
        'phase.detailTitle': '阶段标题',
        'phase.range': '步骤范围',
        'phase.operations': '操作统计',
        'phase.dragHint': '按住卡片拖到相邻阶段即可合并',
        'phase.merged': '已合并',
        'phase.splitDone': '已拆分',
        'toast.merged': '已合并为 1 个阶段',
        'toast.split': '已拆分出新阶段',
        'assistant.reply': '回复',
        'ctrl.resetView': '复位',
        'ctrl.restoreDefaults': '恢复默认',
        'panel.drag': '拖动面板',
        'phase.reset': '恢复自动分段',
        'phase.stepsRange': '步骤',
        'phase.hint': '点击阶段看详情，拖到相邻阶段可合并',
        'nav.back': '总览',
        'nav.location': '当前位置',
        'nav.phaseStart': '回到该阶段开头',
        'nav.phaseBack': '返回阶段总览',
        'health.steps': '步骤',
        'health.time': '耗时',
        'health.errors': '失败',
        'health.files': '文件',
        'ai.button': 'AI 起标题',
        'ai.loading': 'AI 命名中…',
        'ai.failed': 'AI 起标题失败',
        'ai.unavailable': '当前构建没有可用的命令通道',
        'card.toolsUnit': '个操作',
        'card.plusMore': '更多',
        'card.noReply': '这次输入没有产生回复。',
        'card.noDetail': '没有更多细节。',
        'tool.arguments': '调用参数',
        'file.changed': '文件改动',
        'file.op.write': '写入',
        'file.op.create': '新建',
        'file.op.modify': '修改',
        'file.op.delete': '删除',
        'run.title.turn': '从该 Turn 续跑（沙盒）',
        'run.continueHere': '从这里续跑',
        'run.continue': '续跑',
        'run.continueShort': '续跑',
        'run.start.turn': '从该 Turn 续跑',
        'run.target': '分支点',
        'run.targetValue': 'Trace {trace} · Turn {turn}',
        'run.traceShort': 'Trace ',
        'run.turnShort': 'Turn ',
        'run.noTarget': '请先在步骤卡片上点「续跑」',
        'run.approx': '会包含该 Turn 之前的所有步骤作为 seed；续跑指令会作为**新 Trace** 发送（不是同一条 Trace），上下文保持一致。',
        'run.open': '续跑',
        'run.title': '续跑（沙盒）',
        'run.close': '关闭',
        'run.turn': '目标轮次',
        'run.mode': '方式',
        'run.mode.regenerate': '重生成该轮',
        'run.mode.insert': '插入新消息',
        'run.provider': '模型 Provider',
        'run.model': '模型',
        'run.effort': '推理强度',
        'run.message': '续跑指令（必填）',
        'run.messageHint': '告诉 agent 在这个 Turn 之后如何继续（必填）',
        'run.start': '在沙盒中继续',
        'run.starting': '正在创建沙盒与分支…',
        'run.warn': '会真实调用模型并在隔离沙盒中执行工具；续跑会作为新 Trace 发送（seed 含该 Turn 之前的所有步骤），网络请求 / push 等不可撤回。',
        'run.status': '状态',
        'run.branch': '分支会话',
        'run.sandbox': '沙盒',
        'run.diff': '查看差异',
        'run.adopt': '采纳所选',
        'run.adoptAll': '采纳全部',
        'run.revert': '撤回并删除沙盒',
        'run.cancel': '取消执行',
        'run.refresh': '刷新',
        'run.running': '执行中…',
        'run.files': '变更文件',
        'run.selectAll': '全选',
        'run.none': '没有文件变更',
        'run.noCommand': '命令通道不可用',
        'run.notice.adopted': '已采纳 {n} 个文件（已备份，可撤回）',
        'run.notice.reverted': '已撤回并清理沙盒',
        'run.notice.cancelled': '已请求取消',
        'run.notice.drift': '自本轮开始工作区有 {n} 个文件发生漂移',
        'run.drift': '检查漂移',
        'run.adoptHint': '勾选要写回工作区的文件',
        'run.rewind': '回退到此轮',
        'run.rewindStart': '回退到本次 Run 起点',
        'run.rewindArm': '再点一次确认：恢复本次 Run 的基线快照并重新执行',
        'run.rewindConfirm': '确认回退',
        'run.notice.rewound': '已从本次 Run 的基线快照创建新 Run',
        'run.restoredFrom': '恢复自 Run',
        'run.sourceLogChanged': '本次 Run 期间源会话发生变化（源日志指纹不一致）',
        'run.history': '历史运行',
        'run.loadList': '刷新列表',
        'run.error': '执行失败',
        'run.kind.added': '新增',
        'run.kind.modified': '修改',
        'run.kind.deleted': '删除',
        'file.unknown': '文件',
        'file.narr.command': '用命令写入 {file}（{command}）',
        'file.narr.delete': '删除了文件 {file}',
        'file.narr.create': '新建文件 {file}，写入 {lines} 行',
        'file.narr.createNoLines': '新建文件 {file}',
        'file.narr.editBoth': '修改 {file}：新增 {added} 行、删除 {removed} 行',
        'file.narr.editAdded': '修改 {file}：新增 {added} 行',
        'file.narr.editRemoved': '修改 {file}：删除 {removed} 行',
        'file.narr.write': '写入 {file}：共 {lines} 行',
        'file.narr.generic': '{op} {file}',
        'file.narr.header.modify': '修改 {file}：',
        'file.narr.header.write': '写入 {file}：',
        'file.narr.header.create': '新建 {file}：',
        'file.narr.addedSection': '新增「{section}」相关内容',
        'file.narr.removedSection': '移除「{section}」相关内容',
        'file.narr.addedCode': '新增 {names} 等代码',
        'file.narr.removedCode': '移除 {names} 等代码',
        'file.narr.addedStrings': '补充 {n} 条文案',
        'file.narr.removedStrings': '移除 {n} 条文案',
        'file.narr.addedLines': '新增 {n} 行',
        'file.narr.removedLines': '删除 {n} 行',
        'file.factSep': '；',
        'file.nameJoin': '、',
        'file.inferred': '来自命令推断',
        'file.changedLines': '改动行数',
        'file.writtenLines': '写入行数',
        'tool.result': '执行结果',
        'tool.error': '错误',
        'tool.duration': '耗时',
        'tool.status': '状态',
        'assistant.reply': '回复',
        'assistant.thinking': '思考过程',
        'assistant.usage': '用量',
        'user.input': '你的输入',
        'panel.close': '关闭',
        'panel.tools': '本步的工具',
        'panel.hidden': '简化视图隐藏了系统提示词、上下文注入与请求内部细节。',
        'empty.loading': '正在读取轨迹…',
        'empty.none': '还没有可展示的对话记录。',
        'empty.turn': '这次输入没有记录到 agent 过程。',
        'brand.simplified': '简化视图',
        'nav.start': '开头',
        'nav.prev': '上一关键点',
        'nav.next': '下一关键点',
        'nav.final': '最终答复',
        'nav.position': '{k} / {n}',
        'segment.label': '分段',
        'segment.prev': '上一段',
        'segment.next': '下一段',
        'minimap.label': '本轮全貌',
        'detail.title': '事件详情',
        'detail.kind': '类型',
        'detail.status': '状态',
        'detail.turn': '轮次',
        'detail.step': '步',
        'detail.seq': '事件序号',
        'detail.time': '时间',
        'detail.preview': '摘要',
        'detail.raw': '原始数据',
        'detail.empty': '这次输入没有记录到事件。',
        'kind.turn': '轮次',
        'kind.step': '步骤',
        'kind.user': '用户输入',
        'kind.context': '注入的上下文',
        'kind.system': '系统提示词',
        'kind.developer': '工具变更',
        'kind.assistant': '模型输出',
        'kind.attempt': '失败尝试',
        'kind.toolCall': '工具调用',
        'kind.toolResult': '工具结果',
        'kind.request': '模型请求',
        'kind.model': '路由 / 模型',
        'kind.retry': '模型重试',
        'kind.compaction': '上下文压缩',
        'kind.other': '事件',
      },
    }

    /* ------------------------------------------------------------------ style */

    const CSS = `
.dshr-canvas-root {
  display: flex; flex-direction: column; min-height: 0;
  height: calc(100vh - 150px);
  background: var(--dsw-alias-bg-layer-1, #ffffff);
  color: var(--dsw-alias-label-primary, #1b1b1b);
  font-size: 12.5px; line-height: 1.5;
  border-top: 1px solid var(--dsw-alias-border-l1, #e4e6eb);
  position: relative;
}
.dshr-topbar {
  display: flex; align-items: center; gap: 8px; padding: 8px 12px 4px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, #e4e6eb); flex-wrap: wrap;
}
.dshr-brand { display: flex; flex-direction: column; min-width: 0; margin-right: 6px; }
.dshr-brand-title { font-weight: 600; font-size: 13.5px; }
.dshr-brand-sub { color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 11.5px; }
.dshr-grow { flex: 1; }
.dshr-ctl {
  display: inline-flex; align-items: center; gap: 4px;
  font: inherit; font-size: 12px; color: var(--dsw-alias-label-secondary, #4b4f56);
  background: var(--dsw-alias-bg-layer-1, #fff);
  border: 1px solid var(--dsw-alias-border-l1, #e4e6eb);
  border-radius: 7px; padding: 3px 9px; cursor: pointer; white-space: nowrap;
}
.dshr-ctl:hover { background: var(--dsw-alias-bg-layer-3, #eceef2); }
.dshr-ctl:disabled { opacity: .4; cursor: default; }
.dshr-ctl[data-primary="true"] {
  background: var(--dsw-alias-state-business-primary, #247bbf); border-color: transparent; color: #fff; font-weight: 600;
}
.dshr-ctl[data-primary="true"]:hover { filter: brightness(1.06); }
.dshr-ctl[data-active="true"] { background: var(--dsw-alias-bg-layer-3, #eceef2); border-color: var(--dsw-alias-border-l2, #c9cdd4); font-weight: 600; }
.dshr-ctl:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, #247bbf); outline-offset: 1px; }
.dshr-turnbar-tools-wrap { position: relative; }
.dshr-turnbar-tools {
  display: flex; align-items: center; gap: 6px; padding: 5px 12px 3px; flex-wrap: wrap;
}
.dshr-turn-search-wrap { position: relative; display: inline-flex; align-items: center; flex: 1 1 200px; max-width: 320px; }
.dshr-turn-search {
  width: 100%; box-sizing: border-box; height: 24px; padding: 0 24px 0 8px;
  border-radius: 7px; border: 1px solid var(--dsw-alias-border-l1, #e4e6eb);
  background: var(--dsw-alias-bg-layer-1, #fff); color: inherit; font: inherit; font-size: 11.5px;
  outline: none;
}
.dshr-turn-search:focus { border-color: var(--dsw-alias-state-business-primary, #247bbf); }
.dshr-turn-search-clear {
  position: absolute; right: 4px; border: none; background: transparent; cursor: pointer;
  color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 12px; padding: 0 3px;
}
.dshr-turn-filter { padding: 2px 8px; font-size: 11px; border-radius: 999px; border: 1px solid transparent; cursor: pointer; background: var(--dsw-alias-bg-layer-3, #eceef2); color: var(--dsw-alias-label-secondary, #4b4f56); }
.dshr-turn-filter[data-active="true"] { background: rgba(36,123,191,.12); color: var(--dsw-alias-state-business-primary, #247bbf); border-color: rgba(36,123,191,.35); }
.dshr-turn-tools-right { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
.dshr-turn-position { font-size: 11px; color: var(--dsw-alias-label-tertiary, #8a8f98); white-space: nowrap; }
.dshr-turn-group { flex: 1 0 100%; display: flex; align-items: center; gap: 8px; padding: 3px 0 1px; font-size: 10.5px; color: var(--dsw-alias-label-tertiary, #8a8f98); }
.dshr-turn-group::after { content: ''; flex: 1; height: 1px; background: var(--dsw-alias-border-l1, #e4e6eb); }
.dshr-turncard-badges { display: inline-flex; align-items: center; gap: 3px; margin-left: 4px; }
.dshr-turncard-badge { font-size: 9.5px; padding: 0 4px; border-radius: 4px; background: var(--dsw-alias-bg-layer-3, #eceef2); color: var(--dsw-alias-label-tertiary, #8a8f98); white-space: nowrap; }
.dshr-turncard-badge[data-kind="file"] { color: var(--dsw-alias-state-business-primary, #247bbf); }
.dshr-turncard-badge[data-kind="error"] { color: var(--dsw-alias-state-error-primary, #c62828); }
.dshr-turncard mark { background: rgba(255,196,0,.45); color: inherit; border-radius: 2px; padding: 0 1px; }
.dshr-turn-mini {
  position: relative; display: block; padding: 3px 14px 6px;
  overflow-x: auto; overflow-y: hidden; scrollbar-width: none;
}
.dshr-turn-mini::-webkit-scrollbar { display: none; }
.dshr-turn-mini-track { position: relative; display: flex; align-items: center; gap: 2px; width: max-content; padding: 3px 0; }
.dshr-turn-mini-track::before {
  content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 1px;
  background: var(--dsw-alias-border-l1, #e4e6eb); z-index: 0;
}
.dshr-turn-mini-window {
  position: absolute; top: 0; bottom: 0; z-index: 1; pointer-events: none;
  border-left: 1px solid rgba(36,123,191,.4); border-right: 1px solid rgba(36,123,191,.4);
  background: rgba(36,123,191,.10); border-radius: 3px;
}
.dshr-turn-mini-dot {
  position: relative; z-index: 2;
  width: 7px; height: 7px; border-radius: 50%; border: none; padding: 0;
  background: var(--dsw-alias-border-l2, #c9cdd4); cursor: pointer; flex: none;
}
.dshr-turn-mini-dot[data-status="error"] { background: var(--dsw-alias-state-error-primary, #c62828); }
.dshr-turn-mini-dot[data-files="true"] { background: var(--dsw-alias-state-business-primary, #247bbf); }
.dshr-turn-mini-dot[data-active="true"] { box-shadow: 0 0 0 2px rgba(36,123,191,.35); transform: scale(1.15); }
.dshr-turn-mini-dot[data-dim="true"] { opacity: .25; }
.dshr-turn-mini-tick { flex: none; width: 1px; height: 12px; margin: 0 3px; background: var(--dsw-alias-border-l2, #c9cdd4); z-index: 2; }
.dshr-turn-tip {
  position: absolute; z-index: 30; width: 260px; transform: translate(-50%, -100%);
  padding: 7px 9px; border-radius: 9px; pointer-events: none;
  background: var(--dsw-alias-bg-layer-1, #fff); border: 1px solid var(--dsw-alias-border-l1, #e4e6eb);
  box-shadow: 0 14px 34px rgba(20,30,45,.22);
}
.dshr-turn-tip-title { font-size: 11.5px; color: var(--dsw-alias-label-primary, #1b1b1b); line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.dshr-turn-tip-meta { margin-top: 3px; font-size: 10px; color: var(--dsw-alias-label-tertiary, #8a8f98); display: flex; flex-wrap: wrap; gap: 6px; }
.dshr-history-drawer {
  position: absolute; left: 10px; right: 10px; top: 100%; z-index: 20;
  max-height: 46vh; overflow: auto; display: flex; flex-direction: column; gap: 2px;
  padding: 6px; border-radius: 12px; background: var(--dsw-alias-bg-layer-1, #fff);
  border: 1px solid var(--dsw-alias-border-l1, #e4e6eb);
  box-shadow: 0 18px 44px rgba(20,30,45,.22);
}
.dshr-history-row {
  display: flex; align-items: flex-start; gap: 8px; text-align: left; width: 100%;
  padding: 6px 8px; border-radius: 8px; border: 1px solid transparent;
  background: transparent; color: inherit; font: inherit; cursor: pointer;
}
.dshr-history-row:hover { background: var(--dsw-alias-bg-layer-2, #f6f7f9); }
.dshr-history-row[data-active="true"] { background: var(--dsw-alias-bg-layer-3, #eceef2); border-color: var(--dsw-alias-state-business-primary, #247bbf); }
.dshr-history-index { font-size: 10.5px; font-weight: 700; color: var(--dsw-alias-state-business-primary, #247bbf); white-space: nowrap; padding-top: 1px; }
.dshr-history-body { flex: 1; min-width: 0; }
.dshr-history-prompt { font-size: 11.5px; color: var(--dsw-alias-label-secondary, #4b4f56); line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.dshr-history-meta { font-size: 10px; color: var(--dsw-alias-label-tertiary, #8a8f98); margin-top: 1px; display: flex; gap: 6px; flex-wrap: wrap; }
.dshr-history-close { position: sticky; top: 0; align-self: flex-end; border: none; background: transparent; cursor: pointer; color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 13px; padding: 0 4px; }
.dshr-turnbar-wrap {
  position: relative; flex: none;
  border-bottom: 1px solid var(--dsw-alias-border-l1, #e4e6eb);
}
.dshr-turncards {
  display: flex; flex-wrap: wrap; align-content: flex-start; gap: 6px;
  padding: 7px 12px 9px;
  max-height: 132px; overflow-y: auto; scrollbar-width: thin;
}
.dshr-turnbar-toggle {
  padding: 2px 8px; font-size: 11px;
}
.dshr-turnbar-grip {
  position: absolute; left: 0; right: 0; bottom: -5px; height: 11px;
  cursor: ns-resize; z-index: 3; touch-action: none;
  display: flex; align-items: center; justify-content: center;
}
.dshr-turnbar-grip::after {
  content: ''; width: 56px; height: 4px; border-radius: 2px;
  background: var(--dsw-alias-border-l1, #e4e6eb);
  transition: background .15s ease, width .15s ease;
}
.dshr-turnbar-grip:hover::after, .dshr-turnbar-grip:focus-visible::after {
  background: var(--dsw-alias-state-business-primary, #247bbf); width: 84px;
}
.dshr-turnbar-grip:focus-visible { outline: none; }
.dshr-turncard {
  flex: 1 1 220px; min-width: 200px; max-width: 360px; height: 62px;
  display: flex; flex-direction: column; gap: 1px; text-align: left;
  padding: 5px 9px; border-radius: 10px; cursor: pointer; overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1, #e4e6eb);
  background: var(--dsw-alias-bg-layer-1, #fff);
  color: inherit; font: inherit;
}
.dshr-turncard:hover { background: var(--dsw-alias-bg-layer-2, #f6f7f9); }
.dshr-turncard[data-active="true"] {
  background: var(--dsw-alias-bg-layer-3, #eceef2);
  border-color: var(--dsw-alias-state-business-primary, #247bbf);
  box-shadow: 0 0 0 1px rgba(36, 123, 191, .25);
}
.dshr-turncard-head { display: flex; align-items: center; gap: 6px; flex: none; }
.dshr-turncard-index { font-size: 11px; font-weight: 700; color: var(--dsw-alias-state-business-primary, #247bbf); }
.dshr-turncard-meta { margin-left: auto; font-size: 10.5px; color: var(--dsw-alias-label-tertiary, #8a8f98); white-space: nowrap; }
.dshr-turncard-prompt {
  font-size: 11.5px; color: var(--dsw-alias-label-secondary, #4b4f56); line-height: 1.35;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.dshr-turncards-empty { padding: 2px 0; }
.dshr-chip {
  flex: none; max-width: 230px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  padding: 2px 10px; border-radius: 999px; cursor: pointer;
  border: 1px solid var(--dsw-alias-border-l1, #e4e6eb);
  color: var(--dsw-alias-label-secondary, #4b4f56);
  background: var(--dsw-alias-bg-layer-1, #fff);
  font-size: 11.5px;
}
.dshr-chip:hover { background: var(--dsw-alias-bg-layer-2, #f6f7f9); }
.dshr-chip[data-active="true"] {
  background: var(--dsw-alias-bg-layer-3, #eceef2); color: var(--dsw-alias-label-primary, #1b1b1b);
  border-color: var(--dsw-alias-border-l2, #c9cdd4); font-weight: 600;
}
.dshr-chip-index { display: inline-block; margin-right: 6px; color: var(--dsw-alias-label-tertiary, #8a8f98); font-variant-numeric: tabular-nums; }
.dshr-health {
  display: flex; align-items: center; flex-wrap: wrap; gap: 10px; padding: 5px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, #e4e6eb);
  background: var(--dsw-alias-bg-layer-2, #f6f7f9); color: var(--dsw-alias-label-secondary, #4b4f56);
  font-size: 11.5px;
}
.dshr-health-item { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.dshr-health-item b { font-weight: 600; color: var(--dsw-alias-label-primary, #1b1b1b); font-variant-numeric: tabular-nums; }
.dshr-health-error { color: var(--dsw-alias-state-error-primary, #c62828); }
.dshr-breadcrumb {
  display: flex; align-items: center; gap: 6px; padding: 5px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, #e4e6eb);
  background: var(--dsw-alias-bg-layer-2, #f6f7f9); font-size: 12px;
  overflow-x: auto; scrollbar-width: none; white-space: nowrap;
}
.dshr-breadcrumb-link {
  border: none; background: transparent; cursor: pointer; font: inherit; font-size: 12px;
  color: var(--dsw-alias-state-business-primary, #247bbf); padding: 1px 2px; border-radius: 5px;
}
.dshr-breadcrumb-link:hover { background: rgba(36,123,191,.10); }
.dshr-breadcrumb-sep { color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 11px; }
.dshr-breadcrumb-crumb { color: var(--dsw-alias-label-secondary, #4b4f56); }
.dshr-breadcrumb-phase { display: inline-flex; align-items: center; gap: 4px; }
.dshr-breadcrumb-current {
  font-weight: 600; color: var(--dsw-alias-label-primary, #1b1b1b); cursor: pointer;
  padding: 1px 6px; border-radius: 6px; background: var(--dsw-alias-bg-layer-1, #fff);
  border: 1px solid var(--dsw-alias-border-l1, #e4e6eb); font: inherit; font-weight: 600;
}
.dshr-breadcrumb-current:hover { border-color: var(--dsw-alias-state-business-primary, #247bbf); color: var(--dsw-alias-state-business-primary, #247bbf); }
.dshr-breadcrumb-sub { color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 11px; max-width: 180px; overflow: hidden; text-overflow: ellipsis; }
.dshr-breadcrumb-step {
  border: none; background: transparent; cursor: pointer; font: inherit; font-size: 12px;
  color: var(--dsw-alias-label-tertiary, #8a8f98); padding: 0 3px; border-radius: 4px;
}
.dshr-breadcrumb-step:hover:not(:disabled) { background: rgba(36,123,191,.10); color: var(--dsw-alias-state-business-primary, #247bbf); }
.dshr-breadcrumb-step:disabled { opacity: .3; cursor: default; }
.dshr-phase-card {
  position: absolute; box-sizing: border-box; border-radius: 14px; overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1, #e4e6eb);
  background: var(--dsw-alias-bg-layer-1, #fff);
  box-shadow: 0 6px 18px rgba(20, 30, 45, 0.06);
  display: flex; flex-direction: column; text-align: left; cursor: pointer;
  transition: opacity .25s ease, box-shadow .15s ease, border-color .15s ease;
  color: inherit; font: inherit;
}
.dshr-phase-card:hover { border-color: var(--dsw-alias-state-business-primary, #247bbf); box-shadow: 0 10px 26px rgba(20,30,45,.12); }
.dshr-phase-card[data-dim="true"] { opacity: .18; pointer-events: none; }
.dshr-phase-head { display: flex; align-items: center; gap: 6px; padding: 9px 12px 3px; }
.dshr-phase-index { font-weight: 700; font-size: 11.5px; color: var(--dsw-alias-state-business-primary, #247bbf); }
.dshr-phase-time { margin-left: auto; font-size: 11px; color: var(--dsw-alias-label-tertiary, #8a8f98); white-space: nowrap; }
.dshr-phase-title { padding: 0 12px; font-weight: 600; font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshr-phase-sub { padding: 2px 12px 0; color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshr-phase-stats { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 6px 12px 0; font-size: 11px; color: var(--dsw-alias-label-secondary, #4b4f56); flex: none; max-height: 34px; overflow: hidden; }
.dshr-phase-ops { display: inline-flex; align-items: center; gap: 3px; white-space: nowrap; }
.dshr-phase-files {
  padding: 4px 12px 0; font-size: 10.5px; color: var(--dsw-alias-label-tertiary, #8a8f98);
  overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.dshr-phase-card {
  cursor: default;
  transition: left .32s cubic-bezier(.2, .8, .2, 1), top .32s cubic-bezier(.2, .8, .2, 1),
    transform .22s ease, opacity .25s ease, box-shadow .15s ease, border-color .15s ease;
}
.dshr-phase-card[data-dragging="true"] { transition: none; z-index: 4; }
.dshr-phase-card[data-flash="true"] {
  border-color: var(--dsw-alias-state-success-primary, #1a7f37);
  animation: dshr-phase-pop .7s ease;
}
@keyframes dshr-phase-pop {
  0% { transform: scale(.92); box-shadow: 0 0 0 4px rgba(26, 127, 55, .28), 0 4px 12px rgba(20,30,45,.1); }
  55% { transform: scale(1.02); box-shadow: 0 0 0 7px rgba(26, 127, 55, .12), 0 12px 26px rgba(20,30,45,.12); }
  100% { transform: scale(1); }
}
.dshr-toast {
  position: absolute; left: 50%; top: 14px; transform: translateX(-50%);
  z-index: 6; pointer-events: none;
  display: inline-flex; align-items: center; gap: 6px;
  padding: 5px 12px; border-radius: 999px; font-size: 12px;
  color: #fff; background: var(--dsw-alias-state-success-primary, #1a7f37);
  box-shadow: 0 8px 20px rgba(20, 30, 45, .18);
  animation: dshr-toast-in .22s ease;
}
@keyframes dshr-toast-in { from { opacity: 0; transform: translate(-50%, -6px); } to { opacity: 1; transform: translate(-50%, 0); } }
.dshr-phase-card[data-dragging="true"] { opacity: .5; border-style: dashed; }
.dshr-phase-card[data-selected="true"] {
  border-color: var(--dsw-alias-state-business-primary, #247bbf);
  box-shadow: 0 0 0 2px rgba(36,123,191,.16), 0 10px 24px rgba(20,30,45,.12);
}
.dshr-phase-card[data-drop="true"] {
  border-color: var(--dsw-alias-state-success-primary, #1a7f37);
  box-shadow: 0 0 0 3px rgba(26, 127, 55, .18), 0 10px 24px rgba(20, 30, 45, .12);
}
.dshr-phase-main:active { cursor: grabbing; }
.dshr-phase-main {
  display: flex; flex-direction: column; min-height: 0; flex: 1; width: 100%;
  overflow: hidden;
  margin: 0; padding: 0; border: 0; background: transparent; text-align: left;
  font: inherit; color: inherit; cursor: pointer;
}
.dshr-phase-main:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, #247bbf); outline-offset: -2px; border-radius: 12px; }
.dshr-phase-actions { display: flex; align-items: center; gap: 4px; padding: 6px 12px 9px; flex: none; }
.dshr-mini-btn {
  font: inherit; font-size: 10.5px; padding: 1px 7px; border-radius: 999px; cursor: pointer;
  border: 1px solid var(--dsw-alias-border-l1, #e4e6eb); background: var(--dsw-alias-bg-layer-1, #fff);
  color: var(--dsw-alias-label-secondary, #4b4f56);
}
.dshr-mini-btn:hover { background: var(--dsw-alias-bg-layer-3, #eceef2); }
.dshr-mini-btn:disabled { opacity: .35; cursor: default; }
.dshr-phase-open-btn {
  margin-left: auto; padding: 3px 10px; font-size: 11px; font-weight: 600;
  color: #fff; border-color: transparent;
  background: var(--dsw-alias-state-business-primary, #247bbf);
  box-shadow: 0 2px 6px rgba(36,123,191,.22);
}
.dshr-phase-open-btn:hover {
  color: #fff; background: var(--dsw-alias-state-business-primary, #247bbf);
  filter: brightness(1.06);
}
.dshr-phase-open { margin-left: auto; font-size: 10.5px; color: var(--dsw-alias-state-business-primary, #247bbf); }
.dshr-phase-changed {
  display: flex; align-items: center; flex-wrap: nowrap; gap: 6px;
  flex: none; max-height: 26px; overflow: hidden;
  margin: 4px 12px 0; padding: 3px 6px; border-radius: 7px;
  background: rgba(36, 123, 191, .08);
  border: 1px solid rgba(36, 123, 191, .25);
  font-size: 10.5px; color: var(--dsw-alias-label-secondary, #4b4f56);
}
.dshr-changed-badge { flex: none; font-weight: 600; color: var(--dsw-alias-state-business-primary, #247bbf); white-space: nowrap; }
.dshr-changed-delta { color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 10px; white-space: nowrap; flex: none; }
.dshr-changed-file { display: inline-flex; align-items: center; gap: 3px; flex: none; max-width: 132px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; white-space: nowrap; }
.dshr-changed-name { overflow: hidden; text-overflow: ellipsis; }
.dshr-file-op {
  flex: none; display: inline-flex; align-items: center; justify-content: center;
  min-width: 14px; height: 14px; border-radius: 4px; font-size: 10px; font-weight: 700;
  background: var(--dsw-alias-bg-layer-3, #eceef2); color: var(--dsw-alias-label-secondary, #4b4f56);
}
.dshr-file-op[data-op="create"] { background: rgba(26,127,55,.14); color: var(--dsw-alias-state-success-primary, #1a7f37); }
.dshr-file-op[data-op="write"] { background: rgba(36,123,191,.14); color: var(--dsw-alias-state-business-primary, #247bbf); }
.dshr-file-op[data-op="modify"] { background: rgba(178,106,0,.16); color: var(--dsw-alias-state-warn-primary, #b26a00); }
.dshr-file-op[data-op="delete"] { background: rgba(198,40,40,.14); color: var(--dsw-alias-state-error-primary, #c62828); }
.dshr-continue-pill {
  position: absolute; z-index: 8; width: 64px; height: 22px; padding: 0 6px; gap: 3px;
  display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid var(--dsw-alias-state-business-primary, #247bbf); border-radius: 999px;
  background: var(--dsw-alias-state-business-primary, #247bbf); color: #fff;
  font-size: 10.5px; font-weight: 600; line-height: 1; cursor: pointer; white-space: nowrap;
  box-shadow: 0 2px 8px rgba(36,123,191,.28); pointer-events: auto;
}
.dshr-continue-pill:hover { filter: brightness(1.06); }
.dshr-continue-pill:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, #247bbf); outline-offset: 2px; }
.dshr-continue-icon { font-size: 12px; line-height: 1; }
.dshr-stage[data-continue="true"] .dshr-card-foot { padding-right: 84px; }
.dshr-stage[data-continue="true"] .dshr-user .dshr-card-foot { padding-right: 12px; }
.dshr-stage[data-continue="true"] .dshr-group .dshr-card-head { padding-right: 84px; }
.dshr-card-continue {
  font-size: 11px; line-height: 1; padding: 1px 3px; border-radius: 4px; cursor: pointer;
  color: var(--dsw-alias-label-tertiary, #8a8f98);
}
.dshr-card-continue:hover { color: var(--dsw-alias-state-business-primary, #247bbf); background: rgba(36,123,191,.10); }
.dshr-run-panel { top: 56px; right: 14px; width: 430px; max-height: 78%; }
.dshr-run-rewind[data-armed="true"] {
  background: var(--dsw-alias-state-warn-primary, #b26a00); border-color: transparent; color: #fff; font-weight: 600;
}
.dshr-run-warning { color: var(--dsw-alias-state-warn-primary, #b26a00); font-size: 11px; }
.dshr-run-panel .dshr-panel-body { gap: 8px; }
.dshr-run-section { display: flex; flex-direction: column; gap: 6px; }
.dshr-run-section + .dshr-run-section { border-top: 1px solid var(--dsw-alias-border-l1, #e4e6eb); padding-top: 8px; }
.dshr-run-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.dshr-run-label { font-size: 11px; color: var(--dsw-alias-label-secondary, #4b4f56); min-width: 58px; }
.dshr-run-input {
  flex: 1; min-width: 90px; font: inherit; font-size: 11.5px; padding: 3px 6px;
  border: 1px solid var(--dsw-alias-border-l1, #d7dae0); border-radius: 6px;
  background: var(--dsw-alias-bg-layer-1, #fff); color: inherit;
}
.dshr-run-textarea { width: 100%; box-sizing: border-box; min-height: 54px; resize: vertical; }
.dshr-run-warn { font-size: 10.5px; line-height: 1.45; color: #a5690a; background: rgba(214,145,20,.10); border: 1px solid rgba(214,145,20,.30); border-radius: 6px; padding: 5px 7px; }
.dshr-run-meta { font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary, #4b4f56); word-break: break-all; }
.dshr-run-actions { display: flex; flex-wrap: wrap; gap: 5px; }
.dshr-run-list { display: flex; flex-direction: column; gap: 2px; max-height: 180px; overflow: auto; border: 1px solid var(--dsw-alias-border-l1, #e4e6eb); border-radius: 6px; padding: 3px 4px; }
.dshr-run-file { display: flex; align-items: center; gap: 6px; font-size: 11px; padding: 2px 3px; border-radius: 4px; }
.dshr-run-file:hover { background: var(--dsw-alias-bg-layer-2, #f6f7f9); }
.dshr-run-file-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
.dshr-run-kind { font-size: 10px; padding: 0 4px; border-radius: 4px; border: 1px solid currentColor; }
.dshr-run-kind[data-kind="added"] { color: #1f7a3d; }
.dshr-run-kind[data-kind="modified"] { color: #247bbf; }
.dshr-run-kind[data-kind="deleted"] { color: #b3261e; }
.dshr-run-preview-toggle { border: none; background: transparent; cursor: pointer; font-size: 10px; color: var(--dsw-alias-label-tertiary, #8a8f98); padding: 0 2px; }
.dshr-run-preview { margin: 0 0 3px; padding: 4px 6px; max-height: 120px; overflow: auto; font-size: 10px; line-height: 1.4; white-space: pre-wrap; word-break: break-all; background: var(--dsw-alias-bg-layer-2, #f6f7f9); border: 1px solid var(--dsw-alias-border-l1, #e4e6eb); border-radius: 4px; }
.dshr-run-notice { font-size: 11px; color: var(--dsw-alias-state-business-primary, #247bbf); }
.dshr-run-error { font-size: 11px; color: #b3261e; }
.dshr-files-panel {
  left: auto; right: 14px; top: 14px; bottom: auto;
  width: 400px; max-height: 72%;
}
.dshr-file-row {
  display: flex; align-items: flex-start; gap: 8px; width: 100%;
  padding: 7px 6px; border-radius: 8px; border: 1px solid transparent;
  background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer;
}
.dshr-file-row:hover { background: var(--dsw-alias-bg-layer-2, #f6f7f9); }
.dshr-file-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.dshr-file-name { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-primary, #1b1b1b); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshr-file-path { font-size: 10px; color: var(--dsw-alias-label-tertiary, #8a8f98); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshr-file-summary { font-size: 11px; color: var(--dsw-alias-label-secondary, #4b4f56); }
.dshr-file-phases { display: flex; flex-wrap: wrap; gap: 3px; max-width: 96px; justify-content: flex-end; flex: none; }
.dshr-files-total { margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--dsw-alias-border-l1, #e4e6eb); font-size: 11px; color: var(--dsw-alias-label-tertiary, #8a8f98); display: flex; justify-content: flex-end; gap: 10px; }
.dshr-health-filechange {
  padding: 1px 8px; border-radius: 999px; border: none; cursor: pointer; font: inherit;
  background: rgba(36, 123, 191, .10); color: var(--dsw-alias-state-business-primary, #247bbf);
  font-weight: 600;
}
.dshr-health-filechange[data-active="true"] { background: rgba(36, 123, 191, .22); box-shadow: inset 0 0 0 1px rgba(36,123,191,.4); }
.dshr-flash-badge { background: var(--dsw-alias-state-success-primary, #1a7f37); color: #fff; animation: dshr-toast-in .2s ease; }
.dshr-segbar {
  display: flex; align-items: center; gap: 6px; padding: 4px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, #e4e6eb);
  background: var(--dsw-alias-bg-layer-2, #f6f7f9);
}
.dshr-seglist { display: flex; align-items: center; gap: 4px; overflow-x: auto; scrollbar-width: thin; }
.dshr-stage {
  position: relative; flex: 1; min-height: 0; overflow: hidden; cursor: grab;
  user-select: none; -webkit-user-select: none;
  background-color: var(--dsw-alias-bg-layer-1, #ffffff);
  background-image: radial-gradient(var(--dsw-alias-border-l1, #e4e6eb) 1px, transparent 1px);
  background-size: 22px 22px; touch-action: none;
}
.dshr-stage[data-dragging="true"] { cursor: grabbing; }
.dshr-world { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
.dshr-edge { position: absolute; left: 0; top: 0; pointer-events: none; overflow: visible; }
.dshr-edge path { fill: none; stroke: var(--dsw-alias-border-l2, #c9cdd4); stroke-width: 2; }
.dshr-card {
  position: absolute; box-sizing: border-box; border-radius: 14px; overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1, #e4e6eb);
  background: var(--dsw-alias-bg-layer-1, #fff);
  box-shadow: 0 6px 18px rgba(20, 30, 45, 0.06);
  display: flex; flex-direction: column; text-align: left;
  transition: opacity .25s ease;
  cursor: pointer; font: inherit; color: inherit; padding: 0;
}
.dshr-card:hover { border-color: var(--dsw-alias-border-l2, #c9cdd4); box-shadow: 0 10px 24px rgba(20, 30, 45, 0.10); }
.dshr-card[data-dim="true"] { opacity: .18; pointer-events: none; }
.dshr-card[data-selected="true"] { border-color: var(--dsw-alias-state-business-primary, #247bbf); box-shadow: 0 0 0 2px rgba(36,123,191,.16), 0 10px 24px rgba(20,30,45,.12); }
.dshr-card-head { display: flex; align-items: center; gap: 8px; padding: 9px 12px 5px; flex: none; }
.dshr-card-order {
  flex: none; display: inline-flex; align-items: center; justify-content: center;
  min-width: 22px; height: 19px; padding: 0 5px; border-radius: 999px;
  background: var(--dsw-alias-bg-layer-3, #eceef2);
  border: 1px solid var(--dsw-alias-border-l2, #c9cdd4);
  color: var(--dsw-alias-label-secondary, #4b4f56);
  font-size: 10.5px; font-weight: 700; line-height: 1; font-variant-numeric: tabular-nums;
}
.dshr-card-status { flex: none; max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshr-card-title { font-weight: 600; font-size: 12.5px; white-space: nowrap; }
.dshr-card-meta { margin-left: auto; color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 11px; white-space: nowrap; }
.dshr-card-body { padding: 0 12px 10px; overflow: hidden; white-space: pre-wrap; word-break: break-word; flex: 1; color: var(--dsw-alias-label-secondary, #4b4f56); }
.dshr-card-foot { display: flex; align-items: center; gap: 6px; padding: 6px 12px 9px; flex: none; color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 11px; }
.dshr-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; }
.dshr-dot.ok { background: var(--dsw-alias-state-success-primary, #1a7f37); }
.dshr-dot.error { background: var(--dsw-alias-state-error-primary, #c62828); }
.dshr-dot.running { background: var(--dsw-alias-state-business-primary, #247bbf); }
.dshr-dot.aborted { background: var(--dsw-alias-state-warn-primary, #b26a00); }
.dshr-avatar {
  width: 26px; height: 26px; border-radius: 8px; flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--dsw-alias-bg-layer-3, #eceef2); color: var(--dsw-alias-label-secondary, #4b4f56);
}
.dshr-user .dshr-avatar { background: rgba(36,123,191,.12); color: var(--dsw-alias-state-business-primary, #247bbf); }
.dshr-assistant { border-left: 3px solid var(--dsw-alias-state-business-primary, #247bbf); }
.dshr-assistant[data-final="true"] { border-left-color: var(--dsw-alias-state-success-primary, #1a7f37); }
.dshr-assistant[data-terminal="aborted"] { border-left-color: var(--dsw-alias-state-warn-primary, #b26a00); background: rgba(178,106,0,.04); }
.dshr-assistant[data-terminal="error"] { border-left-color: var(--dsw-alias-state-error-primary, #c62828); background: rgba(198,40,40,.04); }
.dshr-assistant[data-terminal="aborted"] .dshr-card-title { color: var(--dsw-alias-state-warn-primary, #b26a00); }
.dshr-assistant[data-terminal="error"] .dshr-card-title { color: var(--dsw-alias-state-error-primary, #c62828); }
.dshr-terminal-hint { font-weight: 600; margin-bottom: 4px; }
.dshr-turn-mini-dot[data-status="aborted"] { background: var(--dsw-alias-state-warn-primary, #b26a00); }
.dshr-assistant[data-final="true"] .dshr-card-title { color: var(--dsw-alias-state-success-primary, #1a7f37); }
.dshr-group { border-style: dashed; }
.dshr-toolcard { border-left: 2px solid var(--dsw-alias-border-l2, #c9cdd4); }
.dshr-toolcard .dshr-card-head { padding: 7px 9px 0; gap: 6px; }
.dshr-toolcard .dshr-card-title { font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; }
.dshr-toolcard .dshr-avatar { width: 20px; height: 20px; border-radius: 6px; }
.dshr-toolcard .dshr-card-body { padding: 2px 9px 4px; font-size: 11px; flex: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dshr-toolcard .dshr-card-foot { padding: 3px 9px 7px; gap: 4px; }
.dshr-toolcard .dshr-card-opline {
  display: flex; align-items: center; gap: 4px;
  margin: 2px 8px 0; padding: 3px 6px; border-radius: 6px;
  background: rgba(36, 123, 191, .08);
  border: 1px solid rgba(36, 123, 191, .25);
  font-size: 10.5px; color: var(--dsw-alias-label-secondary, #4b4f56); overflow: hidden;
}
.dshr-op-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshr-parallel-badge { color: var(--dsw-alias-state-business-primary, #247bbf); background: rgba(36,123,191,.10); }
.dshr-edge .dshr-loop-box {
  fill: none; stroke: var(--dsw-alias-state-business-primary, #247bbf);
  stroke-opacity: .3; stroke-dasharray: 7 6; stroke-width: 1.2;
}
.dshr-edge .dshr-loop-arrow { stroke: var(--dsw-alias-state-business-primary, #247bbf); stroke-opacity: .45; stroke-width: 1.4; }
.dshr-edge .dshr-loop-label { fill: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 11px; }
.dshr-edge marker path { fill: var(--dsw-alias-state-business-primary, #247bbf); }
.dshr-group-rows { display: flex; flex-direction: column; gap: 3px; padding: 0 12px 8px; overflow: hidden; flex: 1; }
.dshr-group-row { display: flex; align-items: center; gap: 7px; min-width: 0; }
.dshr-group-ico { width: 18px; height: 18px; flex: none; display: inline-flex; align-items: center; justify-content: center; color: var(--dsw-alias-label-tertiary, #8a8f98); }
.dshr-group-name { font-size: 11.5px; color: var(--dsw-alias-label-secondary, #4b4f56); white-space: nowrap; }
.dshr-group-target[data-file="true"] {
  flex: none; padding: 0 5px; border-radius: 4px;
  background: rgba(36, 123, 191, .08); border: 1px solid rgba(36, 123, 191, .22);
}
.dshr-group-target {
  font-size: 11px; color: var(--dsw-alias-label-tertiary, #8a8f98);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; flex: 1;
}
.dshr-group-more { font-size: 11px; color: var(--dsw-alias-label-tertiary, #8a8f98); }
.dshr-minimap {
  position: absolute; left: 14px; top: 12px; width: 176px; height: 110px;
  border: 1px solid var(--dsw-alias-border-l1, #e4e6eb); border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #fff) 86%, transparent);
  box-shadow: 0 4px 14px rgba(20,30,45,.08); overflow: hidden; cursor: crosshair;
}
.dshr-minimap[data-empty="true"] { display: none; }
.dshr-minimap-label {
  position: absolute; left: 8px; top: 5px; font-size: 10.5px; color: var(--dsw-alias-label-tertiary, #8a8f98);
  pointer-events: none;
}
.dshr-keynav {
  position: absolute; right: 14px; top: 12px; display: flex; align-items: center; gap: 4px;
  padding: 5px 7px; border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1, #e4e6eb);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #fff) 88%, transparent);
  box-shadow: 0 4px 14px rgba(20,30,45,.08);
}
.dshr-keynav-pos { font-size: 11px; color: var(--dsw-alias-label-tertiary, #8a8f98); font-variant-numeric: tabular-nums; padding: 0 3px; }
.dshr-panel {
  position: absolute; right: 16px; bottom: 16px; width: 390px; max-height: 64%;
  user-select: text; -webkit-user-select: text;
  display: flex; flex-direction: column; z-index: 6;
  background: var(--dsw-alias-bg-layer-1, #fff);
  border: 1px solid var(--dsw-alias-border-l1, #e4e6eb); border-radius: 12px;
  box-shadow: 0 16px 40px rgba(20,30,45,.18);
}
.dshr-panel-head {
  display: flex; align-items: center; gap: 8px; padding: 10px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, #e4e6eb); flex: none;
  cursor: move; touch-action: none; user-select: none;
}
.dshr-panel[dragging="true"] { box-shadow: 0 20px 48px rgba(20, 30, 45, .22); }
.dshr-panel-title { font-weight: 600; font-size: 13px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshr-panel-body { padding: 10px 12px 12px; overflow-y: auto; }
.dshr-panel-close {
  margin-left: auto; border: 0; background: transparent; color: var(--dsw-alias-label-tertiary, #8a8f98);
  font-size: 16px; cursor: pointer; line-height: 1; padding: 2px 4px; border-radius: 6px;
}
.dshr-panel-close:hover { background: var(--dsw-alias-bg-layer-3, #eceef2); }
.dshr-field { margin-bottom: 10px; }
.dshr-field-label { color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 11.5px; margin-bottom: 3px; }
.dshr-field-value { white-space: pre-wrap; word-break: break-word; color: var(--dsw-alias-label-primary, #1b1b1b); }
.dshr-mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px;
  background: var(--dsw-alias-bg-layer-2, #f6f7f9); border: 1px solid var(--dsw-alias-border-l1, #e4e6eb);
  border-radius: 8px; padding: 7px 9px; white-space: pre-wrap; word-break: break-word; margin: 0;
}
.dshr-panel-tool { padding: 8px 0; border-top: 1px dashed var(--dsw-alias-border-l1, #e4e6eb); }
.dshr-panel-tool:first-child { border-top: 0; padding-top: 0; }
.dshr-panel-tool-head { display: flex; align-items: center; gap: 7px; margin-bottom: 4px; }
.dshr-panel-tool-name { font-weight: 600; }
.dshr-empty-note {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  color: var(--dsw-alias-label-tertiary, #8a8f98); pointer-events: none; text-align: center; padding: 24px;
}
.dshr-legend {
  position: absolute; left: 14px; bottom: 12px; display: flex; align-items: center; gap: 6px;
  color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 11px; pointer-events: none;
}
.dshr-badge {
  display: inline-flex; align-items: center; padding: 0 7px; border-radius: 999px; font-size: 10.5px;
  line-height: 17px; background: var(--dsw-alias-bg-layer-3, #eceef2); color: var(--dsw-alias-label-secondary, #4b4f56);
  white-space: nowrap;
}
.dshr-detail-overlay {
  position: absolute; inset: 0; overflow-y: auto; padding: 10px 14px 120px;
  background: var(--dsw-alias-bg-layer-1, #ffffff); z-index: 4;
}
.dshr-detail-row {
  display: grid; grid-template-columns: 52px 104px 16px minmax(0, 1fr) 76px;
  gap: 8px; align-items: center; width: 100%;
  padding: 5px 8px; border-radius: 7px; border: 0; border-bottom: 1px solid var(--dsw-alias-border-l1, #eceef2);
  background: transparent; text-align: left; cursor: pointer; font: inherit; color: inherit;
}
.dshr-detail-row:hover { background: var(--dsw-alias-bg-layer-2, #f6f7f9); }
.dshr-detail-row[data-selected="true"] { background: var(--dsw-alias-bg-layer-3, #eceef2); }
.dshr-detail-seq { color: var(--dsw-alias-label-tertiary, #8a8f98); font-variant-numeric: tabular-nums; font-size: 11px; }
.dshr-detail-kind { font-size: 11.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dshr-detail-preview { color: var(--dsw-alias-label-secondary, #4b4f56); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11.5px; }
.dshr-detail-time { color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 11px; text-align: right; font-variant-numeric: tabular-nums; }
`

    /* ---------------------------------------------------------------- helpers */

    /** Drop any document selection the browser started during a canvas drag. */
    function clearDocumentSelection() {
      try {
        const selection = typeof window !== 'undefined' && typeof window.getSelection === 'function'
          ? window.getSelection()
          : null
        if (selection && selection.rangeCount > 0 && String(selection).length > 0) selection.removeAllRanges()
      } catch {
        // Selection is cosmetic; ignore environments that refuse the API.
      }
    }

    function fallbackT(key) {
      return (DICT.zh && (DICT.zh[key] || DICT.en[key])) || key
    }

    function fmtDuration(ms) {
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return ''
      if (ms < 1000) return `${Math.round(ms)}ms`
      if (ms < 60000) return `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)}s`
      const minutes = Math.floor(ms / 60000)
      const seconds = Math.round((ms % 60000) / 1000)
      return `${minutes}m${seconds}s`
    }

    function fmtClock(time) {
      if (typeof time !== 'number' || !Number.isFinite(time)) return ''
      const date = new Date(time)
      const pad = value => String(value).padStart(2, '0')
      return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    }

    function clipText(value, limit) {
      const text = typeof value === 'string' ? value : ''
      const flat = text.replace(/\s+/g, ' ').trim()
      return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat
    }

    function durationOf(node) {
      if (!node || typeof node.time !== 'number' || typeof node.endTime !== 'number') return undefined
      return node.endTime - node.time
    }

    /** Friendly presentation for a tool call: label, icon family, primary argument. */
    function toolInfo(name, args) {
      const raw = typeof name === 'string' ? name : ''
      const arg = args && typeof args === 'object' ? args : null
      const pick = (...keys) => {
        if (!arg) return ''
        for (const key of keys) {
          const value = arg[key]
          if (typeof value === 'string' && value.trim() !== '') return value
          if (typeof value === 'number') return String(value)
        }
        return ''
      }
      const base = raw.replace(/^(mcp|lsp)__/, '')
      const table = {
        read: ['读取文件', '读取文件', 'file', () => pick('file_path', 'path')],
        write: ['写入文件', '写入文件', 'file', () => pick('file_path', 'path')],
        edit: ['编辑文件', '编辑文件', 'file', () => pick('file_path', 'path')],
        apply_patch: ['修改文件', '修改文件', 'file', () => pick('file_path', 'path', 'patch')],
        glob: ['查找文件', '查找文件', 'search', () => pick('pattern', 'path')],
        grep: ['搜索内容', '搜索内容', 'search', () => pick('pattern', 'query')],
        bash: ['运行命令', '运行命令', 'terminal', () => pick('command')],
        pwsh: ['运行命令', '运行命令', 'terminal', () => pick('command')],
        terminal_open: ['打开终端', '打开终端', 'terminal', () => pick('command')],
        web_search: ['联网搜索', '联网搜索', 'web', () => pick('query')],
        web_fetch: ['读取网页', '读取网页', 'web', () => pick('url')],
        skill: ['加载技能', '加载技能', 'skill', () => pick('name', 'skill')],
        todo_write: ['更新任务', '更新任务', 'list', () => pick('task')],
        present: ['展示结果', '展示结果', 'file', () => pick('path', 'title')],
        subagent: ['子智能体', '子智能体', 'agent', () => pick('description', 'prompt')],
        subagent_fork: ['子智能体', '子智能体', 'agent', () => pick('description', 'prompt')],
        spawn_teammate: ['子智能体', '子智能体', 'agent', () => pick('description', 'prompt')],
        send_message: ['联系子智能体', '联系子智能体', 'agent', () => pick('message', 'name')],
        wait_agent: ['等待子智能体', '等待子智能体', 'agent', () => pick('name')],
        ask_user_question: ['询问用户', '询问用户', 'user', () => pick('question')],
        workflow: ['运行工作流', '运行工作流', 'agent', () => pick('name', 'description')],
        office_render: ['生成文档', '生成文档', 'file', () => pick('path')],
        office_convert: ['转换文档', '转换文档', 'file', () => pick('path')],
      }
      const entry = table[base]
      if (entry) {
        const zh = entry[0]
        const en = entry[1]
        return { zh, en, kind: entry[2], target: entry[3]() }
      }
      if (base.startsWith('cordis_')) return { zh: '插件工具', en: 'Plugin tool', kind: 'tool', target: base }
      return { zh: base || '工具', en: base || 'Tool', kind: 'tool', target: pick('path', 'command', 'query', 'url', 'description') }
    }

    function toolLabel(t, info) {
      return /^[\u4e00-\u9fff]/.test(t('card.you')) ? info.zh : info.en
    }

    /* -------------------------------------------------------------- turn data */

    function buildTurns(nodes) {
      const map = new Map()
      for (const node of nodes) {
        const turnNumber = node.turn
        if (turnNumber === null || turnNumber === undefined) continue
        let turn = map.get(turnNumber)
        if (turn === undefined) {
          turn = { turn: turnNumber, prompt: '', status: 'running', start: node.time, end: null, items: [], userNode: null }
          map.set(turnNumber, turn)
        }
        if (node.kind === 'turn') {
          turn.status = node.status || turn.status
          turn.start = node.time
          turn.end = node.endTime || null
          if (node.preview) turn.prompt = node.preview
          continue
        }
        if (node.kind === 'user') {
          if (turn.userNode === null) turn.userNode = node
          if (!turn.prompt && node.preview) turn.prompt = node.preview
          continue
        }
        if (node.kind === 'assistant' || node.kind === 'tool-call' || node.kind === 'tool-result') {
          turn.items.push(node)
        }
      }
      return [...map.values()].sort((a, b) => a.turn - b.turn)
    }

    /** Pair tool calls with their results and group them under their assistant round. */
    function roundsOf(turn) {
      const items = turn.items.slice().sort((a, b) => a.seq - b.seq)
      const results = new Map()
      for (const item of items) {
        if (item.kind !== 'tool-result') continue
        const callId = item.detail && item.detail.callId
        if (typeof callId === 'string' && callId !== '') results.set(callId, item)
      }
      const rounds = []
      let current = null
      for (const item of items) {
        if (item.kind === 'assistant') {
          current = { assistant: item, tools: [] }
          rounds.push(current)
          continue
        }
        if (item.kind === 'tool-call') {
          const callId = item.detail && item.detail.callId
          const tool = { call: item, result: typeof callId === 'string' ? results.get(callId) : undefined }
          if (current === null) {
            current = { assistant: null, tools: [tool] }
            rounds.push(current)
          } else {
            current.tools.push(tool)
          }
        }
      }
      return rounds
    }

    /** Last event seq that belongs to one ReAct round (assistant + its tools). */
    function roundEndSeq(round) {
      let seq = round.assistant ? round.assistant.seq : 0
      for (const tool of round.tools) {
        if (tool.call && typeof tool.call.seq === 'number') seq = Math.max(seq, tool.call.seq)
        if (tool.result && typeof tool.result.seq === 'number') seq = Math.max(seq, tool.result.seq)
      }
      return seq
    }

    /* ---------------------------------------------------------------- phases */

    const TOOL_BUCKETS = {
      read: 'read', glob: 'read', grep: 'read',
      write: 'edit', edit: 'edit', apply_patch: 'edit',
      bash: 'command', pwsh: 'command', terminal_open: 'command', terminal_read: 'command', terminal_list: 'command', terminal_close: 'command',
      web_search: 'web', web_fetch: 'web',
      subagent: 'agent', subagent_fork: 'agent', spawn_teammate: 'agent', send_message: 'agent', wait_agent: 'agent', interrupt_agent: 'agent', workflow: 'agent',
      skill: 'other', todo_write: 'other', present: 'other', ask_user_question: 'other',
    }

    function bucketOfTool(name) {
      const base = String(name || '').replace(/^(mcp|lsp)__/, '')
      if (TOOL_BUCKETS[base]) return TOOL_BUCKETS[base]
      if (base.startsWith('cordis_')) return 'other'
      if (/(^|_)(read|glob|grep|list|search)$/.test(base)) return 'read'
      return 'other'
    }

    function fileBasename(path) {
      const text = String(path || '')
      const index = Math.max(text.lastIndexOf('/'), text.lastIndexOf('\\'))
      return index >= 0 ? text.slice(index + 1) : text
    }

    /** One round collapsed to the facts phase grouping needs. */
    function describeRound(round, index) {
      const counts = { read: 0, edit: 0, command: 0, web: 0, agent: 0, other: 0 }
      const files = []
      const commands = []
      const fileOps = []
      let errors = 0
      for (const tool of round.tools) {
        const bucket = bucketOfTool(tool.call.title)
        counts[bucket] += 1
        const args = argsOf(tool.call)
        if (args) {
          const file = args.file_path || args.path
          const isTempPath = typeof file === 'string' && (
            file.startsWith('/tmp/') || file.startsWith('/var/folders/')
            || file.startsWith('/private/tmp/') || file.startsWith('/private/var/folders/')
          )
          if (typeof file === 'string' && file !== '' && !isTempPath && !files.includes(file)) files.push(file)
          if (typeof args.command === 'string' && args.command !== '' && commands.length < 2) commands.push(args.command)
        }
        const op = fileOpOf(tool.call.title, args, tool.call.detail && tool.call.detail.args)
        if (op) {
          const existing = fileOps.find(candidate => candidate.kind === op.kind && candidate.path === op.path)
          if (existing) {
            existing.added = (existing.added || 0) + (op.added || 0)
            existing.removed = (existing.removed || 0) + (op.removed || 0)
            existing.count = (existing.count || 1) + 1
            existing.addedLines = [...(existing.addedLines || []), ...(op.addedLines || [])].slice(0, 240)
            existing.removedLines = [...(existing.removedLines || []), ...(op.removedLines || [])].slice(0, 240)
          } else {
            fileOps.push({ ...op, count: 1, addedLines: [...(op.addedLines || [])], removedLines: [...(op.removedLines || [])] })
          }
        }
        if (bucket === 'command' && args && typeof args.command === 'string') {
          for (const inferred of bashFileOps(args.command)) {
            const dedupeKey = `${inferred.kind}:${inferred.path}`
            if (!fileOps.some(existing => `${existing.kind}:${existing.path}` === dedupeKey)) {
              fileOps.push({ ...inferred, snippet: clipText(args.command, 42) })
            }
          }
        }
        if (tool.result && tool.result.status === 'error') errors += 1
      }
      const total = counts.read + counts.edit + counts.command + counts.web + counts.agent + counts.other
      let bucket = 'talk'
      if (total > 0) {
        bucket = ['edit', 'command', 'read', 'web', 'agent', 'other']
          .reduce((best, key) => (counts[key] > counts[best] ? key : best), 'other')
      }
      let startTime
      let endTime
      const observe = (value, isEnd) => {
        if (typeof value !== 'number' || !Number.isFinite(value)) return
        if (startTime === undefined || value < startTime) startTime = value
        if (endTime === undefined || value > endTime) endTime = value
      }
      if (round.assistant) {
        observe(round.assistant.time, false)
        observe(round.assistant.endTime, true)
      }
      for (const tool of round.tools) {
        observe(tool.call.time, false)
        if (tool.result) observe(tool.result.endTime || tool.result.time, true)
      }
      return {
        index,
        bucket,
        parallel: round.tools.length,
        counts,
        files,
        commands,
        fileOps,
        errors,
        narration: (round.assistant && round.assistant.preview) || '',
        startTime,
        endTime,
      }
    }

    /** Fixed window boundaries, used when rule grouping cannot produce 2+ phases. */
    function fixedBoundaries(count) {
      const size = Math.max(4, Math.ceil(count / 8))
      const boundaries = []
      for (let index = size; index < count; index += size) boundaries.push(index)
      return boundaries
    }

    /**
     * Rule grouping: start a phase when the dominant operation changes (after at
     * least two rounds), force-split overlong phases, then merge down to 8.
     */
    function autoBoundaries(descriptors) {
      const count = descriptors.length
      if (count <= 1) return []
      const boundaries = []
      let start = 0
      for (let index = 1; index < count; index += 1) {
        const previous = descriptors[index - 1]
        const current = descriptors[index]
        const changed = previous.bucket !== current.bucket
        const length = index - start
        if (length >= 8 || (changed && length >= 2)) {
          boundaries.push(index)
          start = index
        }
      }
      while (boundaries.length + 1 > 8) {
        let bestIndex = 0
        let bestScore = Infinity
        for (let index = 0; index < boundaries.length; index += 1) {
          const leftStart = index === 0 ? 0 : boundaries[index - 1]
          const leftEnd = boundaries[index]
          const rightEnd = index + 1 < boundaries.length ? boundaries[index + 1] : count
          const sameBucket = descriptors[leftStart] && descriptors[boundaries[index]]
            ? descriptors[leftStart].bucket === descriptors[boundaries[index]].bucket
            : false
          const score = (leftEnd - leftStart) + (rightEnd - leftEnd) - (sameBucket ? 3 : 0)
          if (score < bestScore) {
            bestScore = score
            bestIndex = index
          }
        }
        boundaries.splice(bestIndex, 1)
      }
      if (boundaries.length + 1 < 2 && count >= 6) return fixedBoundaries(count)
      return boundaries
    }

    function summarizePhase(descriptors, start, end, index) {
      const slice = descriptors.slice(start, end)
      const counts = { read: 0, edit: 0, command: 0, web: 0, agent: 0, other: 0 }
      const files = []
      const commands = []
      const fileOps = []
      let errors = 0
      let startTime
      let endTime
      let narration = ''
      let maxParallel = 1
      for (const descriptor of slice) {
        for (const key of Object.keys(counts)) counts[key] += descriptor.counts[key] || 0
        for (const file of descriptor.files) if (files.length < 3 && !files.includes(file)) files.push(file)
        for (const command of descriptor.commands) if (commands.length < 2) commands.push(command)
        for (const op of descriptor.fileOps || []) {
          const existing = fileOps.find(candidate => candidate.kind === op.kind && candidate.path === op.path)
          if (existing) {
            existing.added = (existing.added || 0) + (op.added || 0)
            existing.removed = (existing.removed || 0) + (op.removed || 0)
            existing.count = (existing.count || 1) + (op.count || 1)
            existing.addedLines = [...(existing.addedLines || []), ...(op.addedLines || [])].slice(0, 240)
            existing.removedLines = [...(existing.removedLines || []), ...(op.removedLines || [])].slice(0, 240)
          } else if (fileOps.length < 8) {
            fileOps.push({ ...op, count: op.count || 1, addedLines: [...(op.addedLines || [])], removedLines: [...(op.removedLines || [])] })
          }
        }
        errors += descriptor.errors || 0
        if (typeof descriptor.parallel === 'number') maxParallel = Math.max(maxParallel, descriptor.parallel)
        if (typeof descriptor.startTime === 'number' && (startTime === undefined || descriptor.startTime < startTime)) startTime = descriptor.startTime
        if (typeof descriptor.endTime === 'number' && (endTime === undefined || descriptor.endTime > endTime)) endTime = descriptor.endTime
        if (!narration && descriptor.narration) narration = descriptor.narration
      }
      const duration = startTime !== undefined && endTime !== undefined ? Math.max(0, endTime - startTime) : 0
      const total = counts.read + counts.edit + counts.command + counts.web + counts.agent + counts.other
      const bucket = total === 0
        ? 'talk'
        : ['edit', 'command', 'read', 'web', 'agent', 'other']
          .reduce((best, key) => (counts[key] > counts[best] ? key : best), 'other')
      const changedFiles = [...new Set(fileOps.map(op => op.path).filter(path => path !== ''))]
      return {
        index, start, end, bucket, counts, files, commands, fileOps, errors, duration, narration,
        steps: slice.length, maxParallel, changedFiles: changedFiles.length || fileOps.length,
      }
    }

    function phasesFromBoundaries(descriptors, boundaries) {
      const safe = [...new Set(
        (boundaries || []).filter(value => Number.isInteger(value) && value > 0 && value < descriptors.length),
      )].sort((a, b) => a - b)
      const starts = [0, ...safe]
      return starts.map((start, index) => summarizePhase(
        descriptors,
        start,
        index + 1 < starts.length ? starts[index + 1] : descriptors.length,
        index,
      ))
    }

    /** Turn-level health facts for the overview bar. */
    function summarizeTurn(turn, descriptors) {
      const counts = { read: 0, edit: 0, command: 0, web: 0, agent: 0, other: 0 }
      const files = new Set()
      const changed = new Set()
      let errors = 0
      for (const descriptor of descriptors) {
        for (const key of Object.keys(counts)) counts[key] += descriptor.counts[key] || 0
        for (const file of descriptor.files) files.add(file)
        for (const op of descriptor.fileOps || []) {
          if (op.path !== '') changed.add(op.path)
          else changed.add(`#${changed.size}`)
        }
        errors += descriptor.errors || 0
      }
      const start = turn && typeof turn.start === 'number' ? turn.start : undefined
      const end = turn && typeof turn.end === 'number' ? turn.end : undefined
      const duration = start === undefined ? 0 : (end === undefined ? Math.max(0, Date.now() - start) : end - start)
      return { steps: descriptors.length, duration, counts, errors, files: files.size, fileChanges: changed.size }
    }

    function chunkRounds(rounds) {
      const segments = []
      for (let start = 0; start < rounds.length; start += SEGMENT_SIZE) {
        segments.push({ start, rounds: rounds.slice(start, start + SEGMENT_SIZE) })
      }
      return segments
    }

    function lastAssistantRound(rounds) {
      for (let index = rounds.length - 1; index >= 0; index -= 1) {
        if (rounds[index].assistant) return { round: rounds[index].assistant, index }
      }
      return { round: null, index: null }
    }

    /** Overview layout: input → phase cards → answer, wrapped rows of four. */
    function layoutOverview(turn, phases, answerNode, answerRoundIndex) {
      const columnGap = 84
      const rowGap = 92
      const perRow = 4
      const pad = 120
      const phaseWidth = 300
      const phaseHeight = 176
      const items = []
      items.push({ key: 'user', type: 'user', node: turn ? turn.userNode : null, turn, w: 300, h: 150 })
      for (const phase of phases) {
        // A card with a file-change row and/or wrapped stats needs more room than the
        // base height; growing it keeps the content inside instead of overlapping.
        const changedRows = phase.fileOps && phase.fileOps.length > 0 ? 24 : 0
        items.push({ key: `phase:${phase.index}`, type: 'phase', phase, w: phaseWidth, h: phaseHeight + changedRows })
      }
      items.push({
        key: 'answer', type: 'assistant', node: answerNode, turn,
        round: answerRoundIndex === null ? 0 : answerRoundIndex, final: true, w: phaseWidth, h: phaseHeight,
      })
      const rows = []
      let cursorY = 0
      for (let start = 0; start < items.length; start += perRow) {
        const slice = items.slice(start, start + perRow)
        const rowHeight = Math.max(...slice.map(item => item.h))
        rows.push({ slice, rowHeight, top: cursorY })
        cursorY += rowHeight + rowGap
      }
      const cards = []
      const sequence = []
      rows.forEach(row => {
        row.slice.forEach((item, column) => {
          const card = { ...item, x: column * (phaseWidth + columnGap), y: row.top + (row.rowHeight - item.h) / 2 }
          cards.push(card)
          sequence.push(card.key)
        })
      })
      const edges = []
      for (let index = 1; index < cards.length; index += 1) {
        edges.push({ from: cards[index - 1], to: cards[index], kind: cards[index].x <= cards[index - 1].x ? 'wrap' : 'h' })
      }
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const card of cards) {
        minX = Math.min(minX, card.x)
        minY = Math.min(minY, card.y)
        maxX = Math.max(maxX, card.x + card.w)
        maxY = Math.max(maxY, card.y + card.h)
      }
      const dx = pad - minX
      const dy = pad - minY
      for (const card of cards) {
        card.x += dx
        card.y += dy
      }
      const paths = []
      for (const edge of edges) {
        const from = edge.from
        const to = edge.to
        if (edge.kind === 'wrap') {
          const x1 = from.x + from.w / 2
          const y1 = from.y + from.h
          const x2 = to.x + to.w / 2
          const y2 = to.y
          const step = Math.max(20, (y2 - y1) * 0.55)
          paths.push(`M ${x1} ${y1} C ${x1} ${y1 + step}, ${x2} ${y2 - step}, ${x2} ${y2}`)
        } else {
          const x1 = from.x + from.w
          const y1 = from.y + from.h / 2
          const x2 = to.x
          const y2 = to.y + to.h / 2
          const mid = Math.max(36, (x2 - x1) * 0.45)
          paths.push(`M ${x1} ${y1} C ${x1 + mid} ${y1}, ${x2 - mid} ${y2}, ${x2} ${y2}`)
        }
      }
      const byKey = new Map(cards.map(card => [card.key, card]))
      return {
        cards, byKey, paths,
        sequenceIndex: new Map(sequence.map((key, index) => [key, index])),
        keypoints: [],
        width: maxX - minX + pad * 2,
        height: maxY - minY + pad * 2,
      }
    }

    const SIZE = {
      userW: 300, userH: 150,
      asW: 372, asH: 170,
      groupH: 128, toolH: 124, toolGap: 10,
      gapX: 78, gapY: 18, rowGap: 92, perRow: 3, pad: 120,
    }

    /** One canvas page holds at most this many agent rounds; long turns are segmented. */
    const SEGMENT_SIZE = 6

    /**
     * Absolute-positioned layout for one segment of a turn: serpentine rows.
     * Rounds with 2–3 tool calls fan out into one card per call and converge on the next
     * assistant (parallel branches), while the whole round area is wrapped in a dashed
     * loop container with a back arrow (the agent model↔tools loop).
     */
    function layoutTurn(turn, rounds, offset, includeUser, finalRound) {
      const cards = []
      const edges = []
      const sequence = []
      const userRect = includeUser
        ? { key: 'user', type: 'user', x: 0, y: 0, w: SIZE.userW, h: SIZE.userH, node: turn ? turn.userNode : null, turn }
        : null

      const stride = SIZE.asW + SIZE.gapX
      const firstColX = includeUser ? SIZE.userW + SIZE.gapX : 0
      const toolRowHeight = round => (round.tools.length === 0 ? 0 : round.tools.length > 3 ? SIZE.groupH : SIZE.toolH)
      const rows = []
      let cursorY = 0
      for (let start = 0; start < rounds.length; start += SIZE.perRow) {
        const slice = rounds.slice(start, start + SIZE.perRow)
        const heights = slice.map(round => SIZE.asH + (round.tools.length > 0 ? SIZE.gapY + toolRowHeight(round) : 0))
        const rowHeight = heights.length > 0 ? Math.max(...heights) : SIZE.asH
        rows.push({ start, slice, heights, rowHeight, top: cursorY, cells: [] })
        cursorY += rowHeight + SIZE.rowGap
      }
      rows.forEach(row => {
        row.cells = row.slice.map((round, col) => {
          const columnHeight = row.heights[col]
          const y = row.top + (row.rowHeight - columnHeight) / 2
          const x = firstColX + col * stride
          const roundNumber = offset + row.start + col
          const endSeq = roundEndSeq(round)
          const assistantRect = {
            key: `as:${roundNumber}`, type: 'assistant', x, y, w: SIZE.asW, h: SIZE.asH,
            node: round.assistant, turn, round: roundNumber, final: false, parallel: round.tools.length, endSeq,
          }
          cards.push(assistantRect)
          sequence.push(assistantRect.key)
          const toolRects = []
          if (round.tools.length > 3) {
            const groupRect = {
              key: `group:${roundNumber}`, type: 'group', x, y: y + SIZE.asH + SIZE.gapY,
              w: SIZE.asW, h: SIZE.groupH, tools: round.tools, round: roundNumber, parallel: round.tools.length, endSeq,
            }
            cards.push(groupRect)
            sequence.push(groupRect.key)
            toolRects.push(groupRect)
          } else if (round.tools.length > 0) {
            const toolWidth = (SIZE.asW - (round.tools.length - 1) * SIZE.toolGap) / round.tools.length
            round.tools.forEach((tool, toolIndex) => {
              const rect = {
                key: `tool:${roundNumber}:${toolIndex}`, type: 'tool',
                x: x + toolIndex * (toolWidth + SIZE.toolGap), y: y + SIZE.asH + SIZE.gapY,
                w: toolWidth, h: SIZE.toolH, tool, tools: [tool], round: roundNumber,
                parallel: round.tools.length, toolIndex, endSeq,
              }
              cards.push(rect)
              sequence.push(rect.key)
              toolRects.push(rect)
            })
          }
          return { assistantRect, toolRects }
        })
      })

      // Only the turn's true last assistant is the answer; earlier segments end on a step card.
      if (typeof finalRound === 'number') {
        for (const card of cards) {
          if (card.type === 'assistant' && card.round === finalRound) card.final = true
        }
      }

      const firstRow = rows[0]
      if (userRect !== null && firstRow) userRect.y = firstRow.top + firstRow.rowHeight / 2 - SIZE.userH / 2
      if (userRect !== null) {
        cards.unshift(userRect)
        sequence.unshift('user')
      }

      // Edges: user → assistant → parallel tools ⇀ next assistant.
      let previousTails = userRect !== null ? [userRect] : []
      rows.forEach((row, rowIndex) => {
        row.cells.forEach((cell, col) => {
          const wrap = col === 0 && rowIndex > 0
          previousTails.forEach(tail => {
            edges.push({
              from: tail,
              to: cell.assistantRect,
              kind: wrap ? 'wrap' : previousTails.length > 1 ? 'converge' : 'h',
            })
          })
          if (cell.toolRects.length > 0) {
            cell.toolRects.forEach(rect => {
              edges.push({ from: cell.assistantRect, to: rect, kind: 'diverge' })
            })
            previousTails = cell.toolRects
          } else {
            previousTails = [cell.assistantRect]
          }
        })
      })

      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const card of cards) {
        minX = Math.min(minX, card.x)
        minY = Math.min(minY, card.y)
        maxX = Math.max(maxX, card.x + card.w)
        maxY = Math.max(maxY, card.y + card.h)
      }
      if (!Number.isFinite(minX)) {
        minX = 0; minY = 0; maxX = SIZE.userW; maxY = SIZE.userH
      }
      const dx = SIZE.pad - minX
      const dy = SIZE.pad - minY
      for (const card of cards) {
        card.x += dx
        card.y += dy
      }

      // Loop container around the agent/tool area (user card stays outside the loop).
      const agentCards = cards.filter(card => card.type !== 'user')
      let loop = null
      if (agentCards.length > 1 && rounds.length > 1) {
        const lx = Math.min(...agentCards.map(card => card.x)) - 18
        const ly = Math.min(...agentCards.map(card => card.y)) - 46
        const lr = Math.max(...agentCards.map(card => card.x + card.w)) + 18
        const lb = Math.max(...agentCards.map(card => card.y + card.h)) + 20
        const ax1 = lr - 28
        const ax2 = lx + 28
        loop = {
          x: lx, y: ly, w: lr - lx, h: lb - ly, rounds: rounds.length,
          backPath: `M ${ax1} ${ly - 8} C ${ax1} ${ly - 30}, ${ax2} ${ly - 30}, ${ax2} ${ly - 8}`,
        }
      }

      const byKey = new Map(cards.map(card => [card.key, card]))
      const paths = []
      for (const edge of edges) {
        const from = byKey.get(edge.from.key)
        const to = byKey.get(edge.to.key)
        if (!from || !to) continue
        if (edge.kind === 'h') {
          const x1 = from.x + from.w
          const y1 = from.y + from.h / 2
          const x2 = to.x
          const y2 = to.y + to.h / 2
          const mid = Math.max(36, (x2 - x1) * 0.45)
          paths.push(`M ${x1} ${y1} C ${x1 + mid} ${y1}, ${x2 - mid} ${y2}, ${x2} ${y2}`)
        } else if (edge.kind === 'wrap') {
          const x1 = from.x + from.w / 2
          const y1 = from.y + from.h
          const x2 = to.x + to.w / 2
          const y2 = to.y
          const midY = Math.max(20, (y2 - y1) * 0.55)
          paths.push(`M ${x1} ${y1} C ${x1} ${y1 + midY}, ${x2} ${y2 - midY}, ${x2} ${y2}`)
        } else if (edge.kind === 'converge') {
          const x1 = from.x + from.w
          const y1 = from.y + from.h / 2
          const x2 = to.x
          const y2 = to.y + to.h / 2
          const mid = Math.max(30, (x2 - x1) * 0.55)
          paths.push(`M ${x1} ${y1} C ${x1 + mid} ${y1}, ${x2 - mid} ${y2}, ${x2} ${y2}`)
        } else {
          const x1 = from.x + from.w / 2
          const y1 = from.y + from.h
          const x2 = to.x + to.w / 2
          const y2 = to.y
          const mid = Math.max(16, (y2 - y1) / 2)
          paths.push(`M ${x1} ${y1} C ${x1} ${y1 + mid}, ${x2} ${y2 - mid}, ${x2} ${y2}`)
        }
      }
      const sequenceIndex = new Map(sequence.map((key, index) => [key, index]))
      const keypoints = cards
        .filter(card => card.type === 'user' || card.type === 'assistant')
        .sort((a, b) => sequenceIndex.get(a.key) - sequenceIndex.get(b.key))
      return {
        cards, byKey, paths, sequenceIndex, keypoints, loop,
        width: maxX - minX + SIZE.pad * 2,
        height: maxY - minY + SIZE.pad * 2,
      }
    }

    /* ------------------------------------------------------------------ icons */

    function Icon(props) {
      const kind = props.kind || 'tool'
      const size = props.size || 16
      const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
      const paths = {
        file: [h('path', { key: 'a', d: 'M7 3h7l4 4v14H7z' }), h('path', { key: 'b', d: 'M14 3v5h5' })],
        search: [h('circle', { key: 'a', cx: 11, cy: 11, r: 6 }), h('path', { key: 'b', d: 'M16 16l4 4' })],
        terminal: [h('rect', { key: 'a', x: 3, y: 5, width: 18, height: 14, rx: 2 }), h('path', { key: 'b', d: 'M7 10l3 2-3 2M13 14h4' })],
        web: [h('circle', { key: 'a', cx: 12, cy: 12, r: 8 }), h('path', { key: 'b', d: 'M4 12h16M12 4c2.5 2.4 2.5 13.6 0 16M12 4c-2.5 2.4-2.5 13.6 0 16' })],
        agent: [h('rect', { key: 'a', x: 5, y: 7, width: 14, height: 11, rx: 3 }), h('path', { key: 'b', d: 'M9 12h.01M15 12h.01M12 3v4M8 18v2M16 18v2' })],
        skill: [h('path', { key: 'a', d: 'M12 3l2.2 5.3L20 9.4l-4.4 3.7L17 19l-5-3-5 3 1.4-5.9L4 9.4l5.8-1.1z' })],
        list: [h('path', { key: 'a', d: 'M5 7h14M5 12h14M5 17h9' })],
        user: [h('circle', { key: 'a', cx: 12, cy: 8.5, r: 3.5 }), h('path', { key: 'b', d: 'M5 20c1.2-3.6 4-5 7-5s5.8 1.4 7 5' })],
        tool: [h('path', { key: 'a', d: 'M14.5 6.5a3.5 3.5 0 004.8 4.8L9 21.6 2.4 15 12.5 4.9a3.5 3.5 0 002 1.6z' })],
      }
      return h('svg', common, paths[kind] || paths.tool)
    }

    /* -------------------------------------------------------------- components */

    function CardHead(props) {
      const { t, iconKind, title, status, meta, order } = props
      return h('div', { className: 'dshr-card-head' },
        order !== null && order !== undefined
          ? h('span', { className: 'dshr-card-order', title: `${t('card.order')} ${order}` }, `#${order}`)
          : null,
        h('span', { className: 'dshr-avatar' }, h(Icon, { kind: iconKind })),
        h('span', { className: 'dshr-card-title' }, title),
        status ? h('span', { className: 'dshr-dot ' + status }) : null,
        meta ? h('span', { className: 'dshr-card-meta' }, meta) : null,
      )
    }

    function UserCard(props) {
      const { t, rect, dim, selected, onSelect, order } = props
      const prompt = (rect.node && rect.node.preview) || rect.turn.prompt || ''
      return h('button', {
        type: 'button', className: 'dshr-card dshr-user',
        'data-card': 'true', 'data-dim': dim ? 'true' : 'false', 'data-selected': selected ? 'true' : 'false',
        style: { left: rect.x, top: rect.y, width: rect.w, height: rect.h },
        onClick: () => onSelect(rect), 'aria-label': prompt,
      },
      h(CardHead, { t, iconKind: 'user', title: t('card.you'), order }),
      h('div', { className: 'dshr-card-body' }, clipText(prompt, 230) || '—'),
      h('div', { className: 'dshr-card-foot' },
        h('span', { className: 'dshr-badge' }, `${t('turn.chip')} ${rect.turn.turn}`),
        h('span', { style: { marginLeft: 'auto' } }, statusText(t, rect.turn.status)),
      ),
      )
    }

    function AssistantCard(props) {
      const { t, rect, dim, selected, onSelect, order } = props
      const node = rect.node
      const detail = (node && node.detail) || {}
      const text = (node && node.preview) || ''
      const thought = typeof detail.reasoning === 'string' ? detail.reasoning : ''
      const final = rect.final === true
      const turn = rect.turn || null
      const turnStatus = turn ? turn.status : null
      const terminal = final && (turnStatus === 'aborted' || turnStatus === 'error') ? turnStatus : null
      const running = final && turnStatus === 'running' ? true : false
      const duration = durationOf(node)
      const title = terminal === 'aborted' ? t('card.aborted')
        : terminal === 'error' ? t('card.failed')
          : final ? t('card.answer') : t('card.agent')
      const terminalHint = terminal === 'aborted' ? t('card.terminal.aborted')
        : terminal === 'error' ? t('card.terminal.error')
          : null
      const body = []
      if (terminalHint) body.push(h('div', { key: 'hint', className: 'dshr-terminal-hint' }, terminalHint))
      if (text) body.push(h('span', { key: 'text' }, clipText(text, 260)))
      else if (!terminal && thought) body.push(h('span', { key: 'thought' }, clipText(thought, 200)))
      if (body.length === 0) {
        body.push(h('span', { key: 'empty', className: 'dshr-brand-sub' }, running ? t('card.terminal.running') : t('card.emptyAnswer')))
      }
      return h('button', {
        type: 'button', className: 'dshr-card dshr-assistant',
        'data-card': 'true', 'data-dim': dim ? 'true' : 'false', 'data-selected': selected ? 'true' : 'false',
        'data-final': final ? 'true' : 'false',
        'data-terminal': terminal || undefined,
        style: { left: rect.x, top: rect.y, width: rect.w, height: rect.h },
        onClick: () => onSelect(rect),
        'aria-label': [title, terminalHint || text || ''].filter(Boolean).join(' '),
      },
      h(CardHead, {
        t,
        iconKind: 'agent',
        title,
        status: node ? node.status : (terminal || (running ? 'running' : 'ok')),
        meta: duration !== undefined ? fmtDuration(duration) : '',
        order,
      }),
      h('div', { className: 'dshr-card-body' }, body),
      h('div', { className: 'dshr-card-foot' },
        h('span', { className: 'dshr-badge' }, `${t('card.step')} ${rect.round + 1}`),
        rect.parallel > 1 ? h('span', { className: 'dshr-badge dshr-parallel-badge' }, t('card.parallel').replace('{n}', rect.parallel)) : null,
        thought ? h('span', { className: 'dshr-badge' }, t('assistant.thinking')) : null,
        h('span', { className: 'dshr-card-status', style: { marginLeft: 'auto' } }, terminal ? statusText(t, terminal) : node ? statusText(t, node.status) : running ? statusText(t, 'running') : ''),
      ),
      )
    }

    function ToolGroupCard(props) {
      const { t, rect, dim, selected, onSelect, order } = props
      const tools = rect.tools
      const visible = tools.slice(0, 3)
      return h('button', {
        type: 'button', className: 'dshr-card dshr-group',
        'data-card': 'true', 'data-dim': dim ? 'true' : 'false', 'data-selected': selected ? 'true' : 'false',
        style: { left: rect.x, top: rect.y, width: rect.w, height: rect.h },
        onClick: () => onSelect(rect), 'aria-label': t('card.toolsGroup'),
      },
      h('div', { className: 'dshr-card-head', style: { paddingBottom: '3px' } },
        order !== null && order !== undefined
          ? h('span', { className: 'dshr-card-order', title: `${t('card.order')} ${order}` }, `#${order}`)
          : null,
        h('span', { className: 'dshr-avatar' }, h(Icon, { kind: visible.length > 0 ? toolInfo(visible[0].call.title, argsOf(visible[0].call)).kind : 'tool' })),
        h('span', { className: 'dshr-card-title' }, t('card.toolsGroup')),
        h('span', { className: 'dshr-card-meta' }, `${tools.length} ${t('card.toolsUnit')}`),
      ),
      h('div', { className: 'dshr-group-rows' },
        visible.map((tool, index) => {
          const args = argsOf(tool.call)
          const info = toolInfo(tool.call.title, args)
          let op = fileOpOf(tool.call.title, args, tool.call.detail && tool.call.detail.args)
          if (!op && args && typeof args.command === 'string') {
            const inferred = bashFileOps(args.command)
            if (inferred.length > 0) op = inferred[0]
          }
          const status = tool.result ? (tool.result.status === 'error' ? 'error' : 'ok') : 'running'
          return h('div', { key: index, className: 'dshr-group-row' },
            h('span', { className: 'dshr-group-ico' }, h(Icon, { kind: info.kind, size: 14 })),
            op ? h('span', {
              className: 'dshr-file-op', 'data-op': op.kind,
              title: `${fileOpNarrative(t, op, false)}${op.inferred ? ` · ${t('file.inferred')}` : ''}`,
            }, fileOpGlyph(op.kind)) : null,
            h('span', { className: 'dshr-group-name' }, toolLabel(t, info)),
            h('span', {
              className: 'dshr-group-target',
              'data-file': op ? 'true' : undefined,
              style: op ? { color: 'var(--dsw-alias-label-primary, #1b1b1b)' } : null,
              title: op ? fileOpNarrative(t, op, false) : undefined,
            }, op
              ? `${fileBasename(op.path) || t('file.unknown')}${fileOpCompact(t, op) ? ` · ${fileOpCompact(t, op)}` : ''}`
              : clipText(info.target, 34) || tool.call.title),
            h('span', { className: 'dshr-dot ' + status, style: { marginLeft: 'auto' } }),
          )
        }),
        tools.length > visible.length
          ? h('div', { className: 'dshr-group-more' }, `+${tools.length - visible.length} ${t('card.plusMore')}`)
          : null,
      ),
      )
    }

    function ToolCard(props) {
      const { t, rect, dim, selected, onSelect, order } = props
      const tool = rect.tool || {}
      const args = argsOf(tool.call)
      const info = toolInfo(tool.call ? tool.call.title : '', args)
      let op = tool.call ? fileOpOf(tool.call.title, args, tool.call.detail && tool.call.detail.args) : null
      if (!op && args && typeof args.command === 'string') {
        const inferred = bashFileOps(args.command)
        if (inferred.length > 0) op = inferred[0]
      }
      const status = tool.result ? (tool.result.status === 'error' ? 'error' : 'ok') : 'running'
      return h('button', {
        type: 'button', className: 'dshr-card dshr-toolcard',
        'data-card': 'true', 'data-dim': dim ? 'true' : 'false', 'data-selected': selected ? 'true' : 'false',
        style: { left: rect.x, top: rect.y, width: rect.w, height: rect.h },
        onClick: () => onSelect(rect),
        'aria-label': `${toolLabel(t, info)} ${info.target || tool.call ? tool.call.title : ''}`,
      },
      h('div', { className: 'dshr-card-head' },
        order !== null && order !== undefined
          ? h('span', { className: 'dshr-card-order', title: `${t('card.order')} ${order}` }, `#${order}`)
          : null,
        h('span', { className: 'dshr-avatar' }, h(Icon, { kind: info.kind, size: 13 })),
        h('span', { className: 'dshr-card-title' }, toolLabel(t, info)),
        h('span', { className: 'dshr-dot ' + status, style: { marginLeft: 'auto' } }),
      ),
      h('div', { className: 'dshr-card-body' }, clipText(info.target, 48) || (tool.call ? tool.call.title : '')),
      op
        ? h('div', { className: 'dshr-card-opline', title: `${fileOpNarrative(t, op, false)}${op.inferred ? ` · ${t('file.inferred')}` : ''}` },
          h('span', { className: 'dshr-file-op', 'data-op': op.kind }, fileOpGlyph(op.kind)),
          h('span', { className: 'dshr-op-text' }, fileOpNarrative(t, op, true)),
          )
        : null,
      h('div', { className: 'dshr-card-foot' },
        h('span', { className: 'dshr-badge' }, `${t('card.step')} ${rect.round + 1}`),
      ),
      )
    }

    function argsOf(call) {
      const detail = call && call.detail
      const args = detail && detail.args
      return args !== null && typeof args === 'object' ? args : null
    }

    function statusText(t, status) {
      if (status === 'error') return t('turn.status.error')
      if (status === 'aborted') return t('turn.status.aborted')
      if (status === 'running') return t('turn.status.running')
      return t('turn.status.ok')
    }

    function EdgeLayer(props) {
      const { layout, t } = props
      if (!layout) return null
      if (layout.paths.length === 0 && !layout.loop) return null
      return h('svg', {
        className: 'dshr-edge', width: layout.width, height: layout.height,
        viewBox: `0 0 ${layout.width} ${layout.height}`, 'aria-hidden': true,
      },
      h('defs', null,
        h('marker', {
          id: 'dshr-loop-arrow', viewBox: '0 0 8 8', refX: 6, refY: 4,
          markerWidth: 6, markerHeight: 6, orient: 'auto',
        }, h('path', { d: 'M0 0 L8 4 L0 8 Z' })),
      ),
      layout.loop
        ? h('g', { className: 'dshr-loop' },
          h('rect', {
            className: 'dshr-loop-box',
            x: layout.loop.x, y: layout.loop.y,
            width: layout.loop.w, height: layout.loop.h, rx: 16,
          }),
          h('path', { className: 'dshr-loop-arrow', d: layout.loop.backPath, 'marker-end': 'url(#dshr-loop-arrow)' }),
          h('text', {
            className: 'dshr-loop-label',
            x: layout.loop.x + layout.loop.w / 2, y: layout.loop.y - 22,
            'text-anchor': 'middle',
          }, t('loop.label').replace('{n}', layout.loop.rounds)),
        )
        : null,
      layout.paths.map((d, index) => h('path', { key: index, d })),
      )
    }

    function formatArgs(args, fallback) {
      if (args !== null && typeof args === 'object') {
        const entries = Object.entries(args)
        if (entries.length === 0) return '{}'
        return entries.map(([key, value]) => {
          const text = typeof value === 'string' ? value : JSON.stringify(value)
          return `${key}: ${text}`
        }).join('\n')
      }
      if (typeof fallback === 'string' && fallback !== '') return fallback
      return '—'
    }

    function FileChangesPanel(props) {
      const { t, data, onClose, onJump, panelView } = props
      const files = data && Array.isArray(data.files) ? data.files : []
      const panelStyle = panelView && panelView.pos
        ? { left: panelView.pos.x, top: panelView.pos.y, right: 'auto', bottom: 'auto' }
        : undefined
      return h('div', {
        className: 'dshr-panel dshr-files-panel', role: 'dialog', 'aria-label': t('files.panelTitle'),
        dragging: panelView && panelView.dragging ? 'true' : 'false',
        style: panelStyle,
      },
        h('div', {
          className: 'dshr-panel-head',
          onPointerDown: panelView ? panelView.onDragStart : undefined,
          title: t('panel.drag'),
        },
          h('span', { className: 'dshr-panel-title' }, `${t('files.panelTitle')} · ${files.length}`),
          h('button', {
            type: 'button', className: 'dshr-panel-close', onClick: onClose,
            'aria-label': t('panel.close'),
          }, '✕'),
        ),
        h('div', { className: 'dshr-panel-body' },
          files.length === 0
            ? h('div', { className: 'dshr-brand-sub' }, t('files.none'))
            : files.map(entry => h('button', {
              key: entry.path || `${entry.kind}:${entry.firstRound}`,
              type: 'button',
              className: 'dshr-file-row',
              title: t('files.jumpHint'),
              onClick: () => onJump(entry),
            },
            h('span', { className: 'dshr-file-op', 'data-op': entry.kind }, fileOpGlyph(entry.kind)),
            h('span', { className: 'dshr-file-main' },
              h('span', { className: 'dshr-file-name' }, fileBasename(entry.path) || t('file.unknown')),
              entry.path ? h('span', { className: 'dshr-file-path' }, entry.path) : null,
              h('span', { className: 'dshr-file-summary' },
                fileOpNarrative(t, {
                  kind: entry.kind, path: fileBasename(entry.path), added: entry.added, removed: entry.removed,
                }),
                entry.count > 1 ? ` · ${t('files.times').replace('{n}', String(entry.count))}` : '',
              ),
            ),
            entry.phases.length > 0
              ? h('span', { className: 'dshr-file-phases' },
                entry.phases.map(phaseIndex => h('span', { key: phaseIndex, className: 'dshr-badge' }, `${t('phase.badge')} ${phaseIndex + 1}`)),
              )
              : null,
            )),
          files.length > 0
            ? h('div', { className: 'dshr-files-total' },
              h('span', null, `${t('files.total')} ${files.length}`),
              h('span', null, `+${data.added}`),
              h('span', null, `−${data.removed}`),
            )
            : null,
        ),
      )
    }

    function DetailPanel(props) {
      const { t, target, onClose, panelView } = props
      if (!target) return null
      const panelStyle = panelView && panelView.pos
        ? { left: panelView.pos.x, top: panelView.pos.y, right: 'auto', bottom: 'auto' }
        : undefined
      const panel = (title, children) => h('div', {
        className: 'dshr-panel',
        role: 'dialog',
        'aria-label': title,
        dragging: panelView && panelView.dragging ? 'true' : 'false',
        style: panelStyle,
      },
      h('div', {
        className: 'dshr-panel-head',
        onPointerDown: panelView ? panelView.onDragStart : undefined,
        title: t('panel.drag'),
      },
        h('span', { className: 'dshr-panel-title' }, title),
        h('button', {
          type: 'button', className: 'dshr-panel-close', onClick: onClose,
          onPointerDown: event => event.stopPropagation(),
          'aria-label': t('panel.close'),
        }, '✕'),
      ),
      h('div', { className: 'dshr-panel-body' }, children),
      )
      const field = (label, value) => h('div', { key: label || 'row', className: 'dshr-field' },
        label ? h('div', { className: 'dshr-field-label' }, label) : null,
        h('div', { className: 'dshr-field-value' }, value),
      )

      if (target.type === 'phase') {
        const phase = target.phase
        const aiTitle = target.aiTitle
        const operations = ['read', 'edit', 'command', 'web', 'agent', 'other'].filter(key => phase.counts[key] > 0)
        return panel(`${t('phase.badge')} ${phase.index + 1}${typeof aiTitle === 'string' && aiTitle.trim() !== '' ? ' · AI' : ''}`, [
          field(t('phase.detailTitle'), typeof aiTitle === 'string' && aiTitle.trim() !== '' ? aiTitle : phaseLabel(t, phase)),
          field(`${t('health.steps')} · ${t('health.time')}`, `${phase.steps} · ${fmtDuration(phase.duration)}`),
          field(t('phase.range'), `${phase.start + 1}–${phase.end} ${t('phase.stepsRange')}`),
          phase.narration ? field(t('assistant.reply'), clipText(phase.narration, 400)) : null,
          operations.length > 0
            ? field(t('phase.operations'), operations.map(key => `${t(`phase.${key}`)}×${phase.counts[key]}`).join(' · '))
            : null,
          phase.fileOps && phase.fileOps.length > 0
            ? field(t('file.changed'), phase.fileOps.map(op => fileOpNarrative(t, op, false)).join('\n'))
            : null,
          phase.files.length > 0 ? field(t('health.files'), phase.files.join('\n')) : null,
          phase.errors > 0 ? field(t('health.errors'), String(phase.errors)) : null,
          field(null, h('span', { className: 'dshr-badge' }, t('phase.dragHint'))),
        ].filter(Boolean))
      }
      if (target.type === 'user') {
        const prompt = (target.node && target.node.preview) || target.turn.prompt || ''
        return panel(t('card.you'), [
          field(t('user.input'), prompt || t('card.noDetail')),
          field(null, h('span', { className: 'dshr-badge' }, `${t('turn.chip')} ${target.turn.turn} · ${statusText(t, target.turn.status)}`)),
        ])
      }
      if (target.type === 'assistant') {
        const node = target.node
        if (!node) return panel(t('card.agent'), [field(null, t('card.noReply'))])
        const detail = node.detail || {}
        const usage = detail.usage || null
        return panel(target.final ? t('card.answer') : t('card.agent'), [
          field(t('assistant.reply'), node.preview || t('card.noDetail')),
          detail.reasoning ? field(t('assistant.thinking'), detail.reasoning) : null,
          usage ? field(t('assistant.usage'), `input ${usage.inputTokens || 0} · output ${usage.outputTokens || 0}`) : null,
          field(null, h('span', { className: 'dshr-badge' }, statusText(t, node.status))),
        ].filter(Boolean))
      }
      if (target.type === 'group' || target.type === 'tool') {
        const tools = target.tools || (target.tool ? [target.tool] : [])
        return panel(`${t('panel.tools')} · ${tools.length}`, tools.map((tool, index) => {
          const args = argsOf(tool.call)
          const info = toolInfo(tool.call.title, args)
          const duration = durationOf(tool.call)
          return h('div', { key: index, className: 'dshr-panel-tool' },
            h('div', { className: 'dshr-panel-tool-head' },
              h('span', { className: 'dshr-avatar', style: { width: 22, height: 22, borderRadius: 7 } }, h(Icon, { kind: info.kind, size: 13 })),
              h('span', { className: 'dshr-panel-tool-name' }, toolLabel(t, info)),
              duration !== undefined ? h('span', { className: 'dshr-badge', style: { marginLeft: 'auto' } }, fmtDuration(duration)) : null,
              tool.result && tool.result.status === 'error' ? h('span', { className: 'dshr-badge', style: { color: 'var(--dsw-alias-state-error-primary, #c62828)' } }, t('tool.error')) : null,
            ),
            h('div', { className: 'dshr-field-label' }, t('tool.arguments')),
            h('pre', { className: 'dshr-mono' }, formatArgs(args, tool.call.detail && tool.call.detail.args)),
            h('div', { className: 'dshr-field-label', style: { marginTop: '6px' } }, tool.result ? (tool.result.status === 'error' ? t('tool.error') : t('tool.result')) : t('tool.status')),
            h('div', { className: 'dshr-field-value' }, tool.result ? (tool.result.preview || t('card.noDetail')) : t('turn.status.running')),
          )
        }))
      }
      return null
    }

    function nodeKindLabel(t, node) {
      const map = {
        turn: 'kind.turn', step: 'kind.step', user: 'kind.user', context: 'kind.context',
        system: 'kind.system', developer: 'kind.developer', assistant: 'kind.assistant',
        attempt: 'kind.attempt', 'tool-call': 'kind.toolCall', 'tool-result': 'kind.toolResult',
        request: 'kind.request', model: 'kind.model', retry: 'kind.retry', compaction: 'kind.compaction',
      }
      return t(map[node.kind] || 'kind.other')
    }

    function RawPanel(props) {
      const { t, node, onClose, panelView } = props
      if (!node) return null
      const duration = durationOf(node)
      const detail = node.detail === null || node.detail === undefined ? '' : JSON.stringify(node.detail, null, 2)
      const panelStyle = panelView && panelView.pos
        ? { left: panelView.pos.x, top: panelView.pos.y, right: 'auto', bottom: 'auto' }
        : undefined
      return h('div', {
        className: 'dshr-panel', role: 'dialog', 'aria-label': t('detail.title'),
        dragging: panelView && panelView.dragging ? 'true' : 'false',
        style: panelStyle,
      },
      h('div', {
        className: 'dshr-panel-head',
        onPointerDown: panelView ? panelView.onDragStart : undefined,
        title: t('panel.drag'),
      },
        h('span', { className: 'dshr-panel-title' }, `${t('detail.title')} · ${nodeKindLabel(t, node)}`),
        h('button', {
          type: 'button', className: 'dshr-panel-close', onClick: onClose,
          onPointerDown: event => event.stopPropagation(),
          'aria-label': t('panel.close'),
        }, '✕'),
      ),
      h('div', { className: 'dshr-panel-body' },
        h('div', { className: 'dshr-field' },
          h('div', { className: 'dshr-field-label' }, `${t('detail.seq')} ${node.seq} · ${t('detail.turn')} ${node.turn ?? '-'} · ${t('detail.step')} ${node.step ?? '-'} · ${t('detail.status')} ${statusText(t, node.status)} · ${t('detail.time')} ${fmtClock(node.time)}${duration !== undefined ? ` · ${t('tool.duration')} ${fmtDuration(duration)}` : ''}`),
          h('div', { className: 'dshr-field-value' }, node.preview || '—'),
        ),
        detail ? h('div', { className: 'dshr-field' },
          h('div', { className: 'dshr-field-label' }, t('detail.raw')),
          h('pre', { className: 'dshr-mono' }, detail),
        ) : null,
      ),
      )
    }

    function MiniMap(props) {
      const { t, layout, viewport, stage, onJump } = props
      if (!layout || !stage.width || !stage.height) return null
      const W = 176
      const H = 110
      const inset = 6
      const scale = Math.min((W - inset * 2) / layout.width, (H - inset * 2) / layout.height)
      const ox = (W - layout.width * scale) / 2
      const oy = (H - layout.height * scale) / 2
      const viewWorldW = stage.width / viewport.scale
      const viewWorldH = stage.height / viewport.scale
      const viewX = (-viewport.x / viewport.scale) * scale + ox
      const viewY = (-viewport.y / viewport.scale) * scale + oy
      const viewW = viewWorldW * scale
      const viewH = viewWorldH * scale
      const onPointerDown = event => {
        const rect = event.currentTarget.getBoundingClientRect()
        const worldX = (event.clientX - rect.left - ox) / scale
        const worldY = (event.clientY - rect.top - oy) / scale
        onJump(worldX, worldY)
      }
      return h('div', { className: 'dshr-minimap', onPointerDown, role: 'button', tabIndex: 0, 'aria-label': t('minimap.label'), title: t('minimap.label') },
        h('span', { className: 'dshr-minimap-label' }, t('minimap.label')),
        h('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, 'aria-hidden': true },
          layout.cards.map(card => h('rect', {
            key: card.key,
            x: ox + card.x * scale,
            y: oy + card.y * scale,
            width: Math.max(2, card.w * scale),
            height: Math.max(2, card.h * scale),
            rx: 1.5,
            fill: card.type === 'user'
              ? 'rgba(36,123,191,.55)'
              : card.type === 'assistant' ? 'rgba(75,79,86,.42)' : 'rgba(140,146,155,.28)',
          })),
          h('rect', {
            x: viewX, y: viewY, width: Math.max(3, viewW), height: Math.max(3, viewH),
            fill: 'rgba(36,123,191,.10)', stroke: 'rgba(36,123,191,.85)', strokeWidth: 1.2, rx: 2,
          }),
        ),
      )
    }

    function DetailedList(props) {
      const { t, nodes, selectedSeq, onSelect } = props
      if (nodes.length === 0) return h('div', { className: 'dshr-empty-note' }, t('detail.empty'))
      return h('div', { className: 'dshr-detail-overlay' },
        nodes.map(node => h('button', {
          key: node.id,
          type: 'button',
          className: 'dshr-detail-row',
          'data-selected': selectedSeq === node.seq ? 'true' : 'false',
          onClick: () => onSelect(node),
        },
        h('span', { className: 'dshr-detail-seq' }, `#${node.seq}`),
        h('span', { className: 'dshr-detail-kind' }, nodeKindLabel(t, node)),
        h('span', { className: 'dshr-dot ' + (node.status || 'ok') }),
        h('span', { className: 'dshr-detail-preview' }, clipText(node.preview, 160) || '—'),
        h('span', { className: 'dshr-detail-time' }, fmtClock(node.time)),
        )),
      )
    }

    /* -------------------------------------------------------------------- view */

    const EMPTY_NODES = []

    function kindForBucket(bucket) {
      if (bucket === 'read') return 'search'
      if (bucket === 'edit') return 'file'
      if (bucket === 'command') return 'terminal'
      if (bucket === 'web') return 'web'
      if (bucket === 'agent') return 'agent'
      return 'tool'
    }

    /** Fill a `{token}` template from the locale dictionaries. */
    function fillTemplate(t, key, values) {
      return Object.entries(values).reduce(
        (text, [token, value]) => text.split(`{${token}}`).join(String(value)),
        t(key),
      )
    }

    /** Pull human-meaningful change facts (sections, declarations, strings) out of added/removed lines. */
    function collectChangeFacts(t, op) {
      const added = Array.isArray(op.addedLines) ? op.addedLines : []
      const removed = Array.isArray(op.removedLines) ? op.removedLines : []
      const unique = values => [...new Set(values)]
      const sectionsOf = lines => unique(lines
        .map(line => {
          const match = /^\s{0,3}#{1,6}\s+(.+)$/.exec(line)
          return match ? match[1].trim() : null
        })
        .filter(Boolean))
      const declarationsOf = lines => unique(lines
        .map(line => {
          let match
          if ((match = /^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)/.exec(line))) return match[1]
          if ((match = /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=/.exec(line))) return match[1]
          if ((match = /^\s*(?:export\s+)?(?:class|interface|type)\s+([A-Za-z0-9_$]+)/.exec(line))) return match[1]
          if ((match = /^\s*def\s+([A-Za-z0-9_]+)/.exec(line))) return match[1]
          return null
        })
        .filter(Boolean))
      const stringCountOf = lines => lines.filter(line => /^\s*'[^']+':\s*['"]/.test(line)).length
      const join = t('file.nameJoin')

      const facts = []
      const addedSections = sectionsOf(added)
      const removedSections = sectionsOf(removed)
      const addedDecls = declarationsOf(added).slice(0, 3)
      const removedDecls = declarationsOf(removed).slice(0, 3)
      const addedStrings = stringCountOf(added)
      const removedStrings = stringCountOf(removed)

      if (addedSections.length > 0) facts.push(fillTemplate(t, 'file.narr.addedSection', { section: addedSections[0] }))
      if (addedDecls.length > 0) facts.push(fillTemplate(t, 'file.narr.addedCode', { names: addedDecls.join(join) }))
      if (addedStrings > 0) facts.push(fillTemplate(t, 'file.narr.addedStrings', { n: addedStrings }))
      if (removedSections.length > 0) facts.push(fillTemplate(t, 'file.narr.removedSection', { section: removedSections[0] }))
      if (removedDecls.length > 0) facts.push(fillTemplate(t, 'file.narr.removedCode', { names: removedDecls.join(join) }))
      if (removedStrings > 0) facts.push(fillTemplate(t, 'file.narr.removedStrings', { n: removedStrings }))

      if (facts.length === 0) {
        if (added.length > 0) facts.push(fillTemplate(t, 'file.narr.addedLines', { n: added.length }))
        if (removed.length > 0) facts.push(fillTemplate(t, 'file.narr.removedLines', { n: removed.length }))
      }
      return facts.slice(0, 3)
    }

    /** Very short delta for the narrow phase-card strip; full text lives in the tooltip. */
    function fileOpCompact(t, op) {
      if (op.inferred) return ''
      const parts = []
      if (typeof op.added === 'number' && op.added > 0) parts.push(`+${op.added}`)
      if (typeof op.removed === 'number' && op.removed > 0) parts.push(`−${op.removed}`)
      return parts.join(' ')
    }

    /** Natural-language sentence describing one file operation. */
    function fileOpNarrative(t, op, short) {
      const name = short ? (fileBasename(op.path) || t('file.unknown')) : (op.path || t('file.unknown'))
      const kind = t(`file.op.${op.kind}`)
      const added = typeof op.added === 'number' && op.added > 0 ? Math.round(op.added) : 0
      const removed = typeof op.removed === 'number' && op.removed > 0 ? Math.round(op.removed) : 0
      const countSuffix = () => {
        const parts = []
        if (added > 0) parts.push(`+${added}`)
        if (removed > 0) parts.push(`−${removed}`)
        return parts.length > 0 ? `（${parts.join(' ')}）` : ''
      }
      if (op.inferred) {
        return op.snippet
          ? fillTemplate(t, 'file.narr.command', { file: name, command: op.snippet })
          : fillTemplate(t, 'file.narr.generic', { op: kind, file: name })
      }
      if (op.kind === 'delete') {
        return fillTemplate(t, 'file.narr.delete', { file: name }) + countSuffix()
      }
      if (op.kind === 'create' && added === 0) {
        return fillTemplate(t, 'file.narr.createNoLines', { file: name })
      }

      const facts = collectChangeFacts(t, op)
      const headerKey = op.kind === 'create'
        ? 'file.narr.header.create'
        : op.kind === 'write' ? 'file.narr.header.write' : 'file.narr.header.modify'
      if (facts.length > 0) {
        return fillTemplate(t, headerKey, { file: name }) + facts.join(t('file.factSep')) + countSuffix()
      }
      if (op.kind === 'write' && added > 0) return fillTemplate(t, 'file.narr.write', { file: name, lines: added })
      if (op.kind === 'modify' || op.kind === 'edit') {
        if (added > 0 && removed > 0) return fillTemplate(t, 'file.narr.editBoth', { file: name, added, removed })
        if (added > 0) return fillTemplate(t, 'file.narr.editAdded', { file: name, added })
        if (removed > 0) return fillTemplate(t, 'file.narr.editRemoved', { file: name, removed })
      }
      return fillTemplate(t, 'file.narr.generic', { op: kind, file: name })
    }

    /** One-line summary of what a file operation changed. */
    function fileOpSummary(t, op) {
      const parts = []
      if (typeof op.added === 'number' && op.added > 0) parts.push(`+${op.added}`)
      if (typeof op.removed === 'number' && op.removed > 0) parts.push(`−${op.removed}`)
      const delta = parts.join(' ')
      if (op.inferred) {
        return `${t(`file.op.${op.kind}`)}${op.snippet ? ` · ${op.snippet}` : ''}`
      }
      if (delta !== '') return `${t(`file.op.${op.kind}`)} ${delta}`
      return t(`file.op.${op.kind}`)
    }

    /** Glyph and tone for one file operation. */
    function fileOpGlyph(kind) {
      if (kind === 'create') return '＋'
      if (kind === 'delete') return '−'
      if (kind === 'modify') return '✎'
      return '✎'
    }

    /**
     * Classify a tool call that writes the workspace: write / edit / patch style
     * tools become a file operation with a path when the arguments expose one.
     */
    function fileOpOf(name, args, rawText) {
      const base = String(name || '').replace(/^(mcp|lsp)__/, '')
      const arg = args && typeof args === 'object' ? args : null
      const text = typeof rawText === 'string' ? rawText : ''
      let kind = null
      if (base === 'write') kind = 'write'
      else if (base === 'edit' || base === 'str_replace_editor') kind = 'modify'
      else if (base === 'delete' || base === 'remove' || base === 'rm') kind = 'delete'
      else if (base === 'apply_patch') {
        if (/\*\*\* Add File:/.test(text)) kind = 'create'
        else if (/\*\*\* Delete File:/.test(text)) kind = 'delete'
        else kind = 'modify'
      } else {
        return null
      }
      let path = ''
      if (arg) {
        if (typeof arg.file_path === 'string') path = arg.file_path
        else if (typeof arg.path === 'string') path = arg.path
      }
      if (path === '' && base === 'apply_patch') {
        const match = /(?:Add|Update|Delete) File: ([^\n]+)/.exec(text)
        if (match) path = match[1].trim()
      }
      const toLines = value => (typeof value === 'string' && value !== '' ? value.split('\n').slice(0, 240) : [])
      let addedLines = []
      let removedLines = []
      if (base === 'edit' || base === 'str_replace_editor') {
        addedLines = toLines(arg && arg.new_string)
        removedLines = toLines(arg && arg.old_string)
        if (addedLines.length === 0 && removedLines.length === 0) addedLines = toLines(arg && arg.file_text)
      } else if (base === 'write') {
        addedLines = toLines(arg && arg.content)
      } else if (base === 'apply_patch' && text !== '') {
        for (const line of text.split('\n')) {
          if (/^\+(?!\+\+)/.test(line)) addedLines.push(line.slice(1))
          else if (/^-(?!--)/.test(line)) removedLines.push(line.slice(1))
          if (addedLines.length >= 240 && removedLines.length >= 240) break
        }
      }
      return { kind, path, added: addedLines.length, removed: removedLines.length, addedLines, removedLines }
    }

    /**
     * Best-effort file operations from a shell command: redirections, tee,
     * in-place sed, rm/mv, and Python/PowerShell write calls in heredocs.
     * These are marked as inferred because the command text is all we have.
     */
    function bashFileOps(command) {
      if (typeof command !== 'string' || command === '') return []
      // Heredoc bodies are script payloads, not shell syntax: their embedded
      // regexes and strings would otherwise look like redirections.
      const script = command.replace(/<<-?\s*(['"]?)(\w+)\1\r?\n[\s\S]*?\n\2\b/g, '')
      const ops = []
      const looksLikePath = path => /[\/.]/.test(path) || /README|Makefile|Dockerfile/i.test(path)
      const push = (kind, rawPath) => {
        if (typeof rawPath !== 'string') return
        const path = rawPath.replace(/^['"]|['"]$/g, '').replace(/[),;]+$/, '')
        if (path === '' || path.startsWith('-') || path.startsWith('/dev/')) return
        if (path.startsWith('/tmp/') || path.startsWith('/var/folders/') || path.startsWith('/private/tmp/')) return
        if (path.includes('$') || path.includes('{') || path.includes('(') || path.includes('\\')) return
        if (!looksLikePath(path)) return
        if (!ops.some(op => op.kind === kind && op.path === path)) ops.push({ kind, path, inferred: true })
      }
      for (const match of script.matchAll(/(?:^|[^0-9])>{1,2}\s*([^\s;|&)]+)/g)) push('write', match[1])
      for (const match of script.matchAll(/\btee\s+(?:-a\s+)?([^\s;|&)]+)/g)) push('write', match[1])
      for (const match of script.matchAll(/\bsed\s+-i[^\n]*?\s([^\s;|&'"]+)\s*(?:$|[;&|])/g)) push('modify', match[1])
      for (const match of script.matchAll(/\brm\s+(?:-[a-zA-Z]+\s+)*([^\s;|&)]+)/g)) push('delete', match[1])
      for (const match of script.matchAll(/\bmv\s+[^\s;|&]+\s+([^\s;|&]+)/g)) push('modify', match[1])
      for (const match of script.matchAll(/open\(\s*['"]([^'"]+)['"]\s*,\s*['"][wa]/g)) push('write', match[1])
      return ops.slice(0, 6)
    }

    const MINUTE_MS = 60 * 1000
    const HOUR_MS = 60 * MINUTE_MS
    const DAY_MS = 24 * HOUR_MS

    /** Relative timestamp for the input-history cards ("刚刚" / "5 分钟前" / "3 小时前" / "12/2"). */
    function relativeTime(t, ts) {
      if (typeof ts !== 'number' || !Number.isFinite(ts)) return ''
      const diff = Date.now() - ts
      if (diff < MINUTE_MS) return t('turn.justNow')
      if (diff < HOUR_MS) return t('turn.minutesAgo').replace('{n}', String(Math.floor(diff / MINUTE_MS)))
      if (diff < DAY_MS) return t('turn.hoursAgo').replace('{n}', String(Math.floor(diff / HOUR_MS)))
      const date = new Date(ts)
      return `${date.getMonth() + 1}/${date.getDate()}`
    }

    /** Stable calendar-day key used to group inputs. */
    function dayKey(ts) {
      const date = new Date(ts)
      return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
    }

    /** Group header label: 今天 / 昨天 / M/D. */
    function dayLabel(t, ts) {
      const date = new Date(ts)
      const now = new Date()
      const startOf = value => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
      const days = Math.round((startOf(now) - startOf(date)) / DAY_MS)
      if (days === 0) return t('turn.today')
      if (days === 1) return t('turn.yesterday')
      return `${date.getMonth() + 1}/${date.getDate()}`
    }

    /** Split text into plain strings and <mark> nodes for the search term. */
    function highlightSegments(text, query) {
      const raw = String(text || '')
      const needle = String(query || '').trim()
      if (needle === '') return raw
      const lower = raw.toLowerCase()
      const target = needle.toLowerCase()
      const out = []
      let cursor = 0
      let found = lower.indexOf(target)
      while (found !== -1) {
        if (found > cursor) out.push(raw.slice(cursor, found))
        out.push(h('mark', { key: out.length }, raw.slice(found, found + target.length)))
        cursor = found + target.length
        found = lower.indexOf(target, cursor)
      }
      if (cursor < raw.length) out.push(raw.slice(cursor))
      return out
    }

    /** Combined AI title for a merged phase, bounded for the card header. */
    function combineTitles(first, second) {
      const left = typeof first === 'string' ? first.trim() : ''
      const right = typeof second === 'string' ? second.trim() : ''
      if (left && right && left !== right) {
        const joined = `${left} / ${right}`
        return joined.length > 30 ? `${joined.slice(0, 29)}…` : joined
      }
      return left || right || undefined
    }

    function phaseLabel(t, phase) {
      const label = t(`phase.${phase.bucket}`)
      if ((phase.bucket === 'edit' || phase.bucket === 'read') && phase.files.length > 0) {
        return `${label} ${fileBasename(phase.files[0])}`
      }
      return label
    }

    function Phase1RunPanel(props) {
      const { t, request, target, onClose } = props
      const [provider, setProvider] = React.useState('')
      const [model, setModel] = React.useState('')
      const [effort, setEffort] = React.useState('')
      const [message, setMessage] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')
      const [notice, setNotice] = React.useState('')
      const [run, setRun] = React.useState(null)
      const [files, setFiles] = React.useState(null)
      const [selected, setSelected] = React.useState({})
      const [history, setHistory] = React.useState(null)
      const [previewPath, setPreviewPath] = React.useState(null)
      const [rewindArmed, setRewindArmed] = React.useState(false)
      const running = run && (run.status === 'continuing' || run.status === 'preparing')
      const terminal = run && !running

      React.useEffect(() => { setRewindArmed(false) }, [run && run.runId])

      const call = React.useCallback(async payload => {
        if (typeof request !== 'function') throw new Error(t('run.noCommand'))
        return request(payload)
      }, [request, t])

      const fail = cause => setError(cause && cause.message ? cause.message : String(cause))

      const loadHistory = async () => {
        try {
          const answered = await call({ action: 'list' })
          setHistory(Array.isArray(answered.runs) ? answered.runs : [])
        } catch (cause) {
          fail(cause)
        }
      }

      React.useEffect(() => {
        loadHistory()
      }, [])

      React.useEffect(() => {
        if (!running || !run) return undefined
        let disposed = false
        const timer = setInterval(() => {
          call({ action: 'status', runId: run.runId })
            .then(answered => {
              if (!disposed && answered && answered.run) setRun(answered.run)
            })
            .catch(() => {})
        }, 2500)
        return () => {
          disposed = true
          clearInterval(timer)
        }
      }, [running, run && run.runId, call])

      const start = async () => {
        setBusy(true)
        setError('')
        setNotice('')
        setFiles(null)
        try {
          if (!target || typeof target.endSeq !== 'number') throw new Error(t('run.noTarget'))
          const payload = {
            action: 'create',
            atSeq: target.endSeq,
            roundNumber: target.turn,
            message,
          }
          if (provider.trim() !== '' && model.trim() !== '') {
            payload.model = {
              provider: provider.trim(),
              model: model.trim(),
              ...(effort.trim() !== '' ? { reasoningEffort: effort.trim() } : {}),
            }
          }
          const answered = await call(payload)
          setRun(answered.run)
          loadHistory()
        } catch (cause) {
          fail(cause)
        } finally {
          setBusy(false)
        }
      }

      const refresh = async () => {
        if (!run) return
        setBusy(true)
        setError('')
        try {
          const answered = await call({ action: 'status', runId: run.runId })
          if (answered && answered.run) setRun(answered.run)
        } catch (cause) {
          fail(cause)
        } finally {
          setBusy(false)
        }
      }

      const loadDiff = async () => {
        if (!run) return
        setBusy(true)
        setError('')
        try {
          const answered = await call({ action: 'diff', runId: run.runId })
          const entries = Array.isArray(answered.files) ? answered.files : []
          setFiles(entries)
          const next = {}
          for (const entry of entries) next[entry.path] = true
          setSelected(next)
          if (entries.length === 0) setNotice(t('run.none'))
        } catch (cause) {
          fail(cause)
        } finally {
          setBusy(false)
        }
      }

      const adopt = async all => {
        if (!run) return
        const paths = files ? Object.keys(selected).filter(key => selected[key]) : []
        if (!all && paths.length === 0) {
          setError(t('run.adoptHint'))
          return
        }
        setBusy(true)
        setError('')
        try {
          const answered = await call({ action: 'adopt', runId: run.runId, ...(all ? {} : { files: paths }) })
          setNotice(t('run.notice.adopted').replace('{n}', String((answered.adopted || []).length)))
          if (answered.run) setRun(answered.run)
          setFiles(null)
        } catch (cause) {
          fail(cause)
        } finally {
          setBusy(false)
        }
      }

      const revert = async () => {
        if (!run) return
        setBusy(true)
        setError('')
        try {
          const answered = await call({ action: 'revert', runId: run.runId })
          if (answered.run) setRun(answered.run)
          setNotice(t('run.notice.reverted'))
          setFiles(null)
          if (answered.warnings && answered.warnings.length > 0) setNotice(`${t('run.notice.reverted')} · ${answered.warnings.join('; ')}`)
        } catch (cause) {
          fail(cause)
        } finally {
          setBusy(false)
        }
      }

      const cancel = async () => {
        if (!run) return
        setBusy(true)
        setError('')
        try {
          const answered = await call({ action: 'cancel', runId: run.runId })
          if (answered.run) setRun(answered.run)
          setNotice(t('run.notice.cancelled'))
        } catch (cause) {
          fail(cause)
        } finally {
          setBusy(false)
        }
      }

      const drift = async () => {
        if (!run) return
        setBusy(true)
        setError('')
        try {
          const answered = await call({ action: 'drift', runId: run.runId })
          setNotice(t('run.notice.drift').replace('{n}', String(answered.count || 0)))
        } catch (cause) {
          fail(cause)
        } finally {
          setBusy(false)
        }
      }

      const rewind = async () => {
        if (!run) return
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const answered = await call({ action: 'rewind', runId: run.runId })
          if (answered.run) setRun(answered.run)
          setFiles(null)
          setRewindArmed(false)
          setNotice(t('run.notice.rewound'))
          loadHistory()
        } catch (cause) {
          setRewindArmed(false)
          fail(cause)
        } finally {
          setBusy(false)
        }
      }

      const allChecked = files && files.length > 0 ? files.every(entry => selected[entry.path]) : false
      const canRewind = Boolean(run
        && ['done', 'error', 'cancelled', 'reverted', 'adopted'].includes(run.status)
        && Array.isArray(run.snapshots)
        && run.snapshots.includes('baseline'))

      return h('div', { className: 'dshr-panel dshr-run-panel', role: 'dialog', 'aria-label': t('run.title.turn') },
        h('div', { className: 'dshr-panel-head' },
          h('span', { className: 'dshr-panel-title' }, t('run.title.turn')),
          h('button', { type: 'button', className: 'dshr-panel-close', onClick: onClose, 'aria-label': t('run.close') }, '✕'),
        ),
        h('div', { className: 'dshr-panel-body' },
          h('div', { className: 'dshr-run-section' },
            h('div', { className: 'dshr-run-meta' },
              h('div', null, `${t('run.target')}: ${t('run.targetValue').replace('{trace}', String(target ? target.trace : '?')).replace('{turn}', String(target ? target.turn : '?'))}${target && target.phase ? ` · ${t('phase.badge')} ${target.phase}` : ''}`),
            ),
            h('div', { className: 'dshr-run-row' },
              h('span', { className: 'dshr-run-label' }, t('run.provider')),
              h('input', { className: 'dshr-run-input', type: 'text', value: provider, placeholder: 'deepseek', onChange: event => setProvider(event.target.value) }),
            ),
            h('div', { className: 'dshr-run-row' },
              h('span', { className: 'dshr-run-label' }, t('run.model')),
              h('input', { className: 'dshr-run-input', type: 'text', value: model, placeholder: 'deepseek-chat', onChange: event => setModel(event.target.value) }),
              h('span', { className: 'dshr-run-label' }, t('run.effort')),
              h('input', { className: 'dshr-run-input', type: 'text', value: effort, placeholder: 'high', onChange: event => setEffort(event.target.value) }),
            ),
            h('div', { className: 'dshr-run-row' },
              h('span', { className: 'dshr-run-label' }, `${t('run.message')} *`),
            ),
            h('textarea', {
              className: 'dshr-run-input dshr-run-textarea', value: message,
              placeholder: t('run.messageHint'),
              onChange: event => setMessage(event.target.value),
            }),
            h('div', { className: 'dshr-run-warn' }, t('run.warn')),
            h('div', { className: 'dshr-run-meta' }, t('run.approx')),
            h('div', { className: 'dshr-run-actions' },
              h('button', {
                type: 'button', className: 'dshr-ctl', 'data-primary': 'true',
                disabled: busy, onClick: start,
              }, busy ? t('run.starting') : `▶ ${t('run.start.turn')}`),
            ),
          ),
          h('div', { className: 'dshr-run-section' },
            h('div', { className: 'dshr-run-row' },
              h('span', { className: 'dshr-run-label' }, t('run.history')),
              h('button', { type: 'button', className: 'dshr-ctl', disabled: busy, onClick: loadHistory }, t('run.loadList')),
            ),
            history && history.length > 0
              ? h('div', { className: 'dshr-run-list' },
                history.map(item => h('button', {
                  key: item.runId,
                  type: 'button',
                  className: 'dshr-run-file',
                  style: { textAlign: 'left', border: 'none', background: 'transparent', cursor: 'pointer', font: 'inherit' },
                  onClick: () => { setRun(item); setFiles(null); setNotice(''); setError('') },
                },
                h('span', { className: 'dshr-run-kind', 'data-kind': item.status === 'error' ? 'deleted' : item.status === 'done' ? 'added' : 'modified' }, item.status),
                h('span', { className: 'dshr-run-file-name' }, `#${item.runId.slice(0, 8)} · ${t('run.traceShort')}T${item.targetTurn} · ${item.mode}${item.sourceRound ? ` · ${t('run.turnShort')}${item.sourceRound}` : ''}`),
                )),
                )
              : h('div', { className: 'dshr-run-meta' }, t('run.none')),
          ),
          run
            ? h('div', { className: 'dshr-run-section' },
              h('div', { className: 'dshr-run-meta' },
                h('div', null, `${t('run.status')}: ${run.status}${running ? ` · ${t('run.running')}` : ''}`),
                h('div', null, `${t('run.sandbox')}: ${run.sandboxPath}`),
                h('div', null, `${t('run.branch')}: ${run.branchSessionId || '—'}`),
                run.restoredFrom ? h('div', null, `${t('run.restoredFrom')}: ${String(run.restoredFrom).slice(0, 8)}`) : null,
                run.sourceLogIntact === false ? h('div', { className: 'dshr-run-warning' }, t('run.sourceLogChanged')) : null,
                run.error ? h('div', { className: 'dshr-run-error' }, `${t('run.error')}: ${run.error}`) : null,
              ),
              h('div', { className: 'dshr-run-actions' },
                h('button', { type: 'button', className: 'dshr-ctl', disabled: busy, onClick: refresh }, t('run.refresh')),
                h('button', { type: 'button', className: 'dshr-ctl', disabled: busy, onClick: loadDiff }, t('run.diff')),
                h('button', { type: 'button', className: 'dshr-ctl', disabled: busy, onClick: () => adopt(false) }, t('run.adopt')),
                h('button', { type: 'button', className: 'dshr-ctl', disabled: busy || !files || files.length === 0, onClick: () => adopt(true) }, t('run.adoptAll')),
                h('button', { type: 'button', className: 'dshr-ctl', disabled: busy, onClick: drift }, t('run.drift')),
                h('button', { type: 'button', className: 'dshr-ctl', disabled: busy, onClick: cancel, hidden: !running }, t('run.cancel')),
                canRewind
                  ? h('button', {
                    type: 'button', className: 'dshr-ctl dshr-run-rewind',
                    'data-armed': rewindArmed ? 'true' : 'false',
                    disabled: busy,
                    title: t('run.rewindArm'),
                    onClick: () => {
                      if (!rewindArmed) {
                        setRewindArmed(true)
                        setNotice(t('run.rewindArm'))
                        return
                      }
                      rewind()
                    },
                  }, rewindArmed ? t('run.rewindConfirm') : t('run.rewindStart'))
                  : null,
                h('button', { type: 'button', className: 'dshr-ctl', disabled: busy, onClick: revert }, t('run.revert')),
              ),
              files
                ? h('div', { className: 'dshr-run-section' },
                  h('div', { className: 'dshr-run-row' },
                    h('span', { className: 'dshr-run-label' }, `${t('run.files')} (${files.length})`),
                    h('button', {
                      type: 'button', className: 'dshr-ctl',
                      onClick: () => {
                        const next = {}
                        for (const entry of files) next[entry.path] = !allChecked
                        setSelected(next)
                      },
                    }, t('run.selectAll')),
                  ),
                  files.length === 0
                    ? h('div', { className: 'dshr-run-meta' }, t('run.none'))
                    : h('div', { className: 'dshr-run-list' },
                      files.map(entry => h(React.Fragment, { key: entry.path },
                        h('label', { className: 'dshr-run-file' },
                        h('input', {
                          type: 'checkbox', checked: Boolean(selected[entry.path]),
                          onChange: event => setSelected(current => ({ ...current, [entry.path]: event.target.checked })),
                        }),
                        h('span', { className: 'dshr-run-kind', 'data-kind': entry.kind }, t(`run.kind.${entry.kind}`)),
                        h('span', { className: 'dshr-run-file-name', title: entry.path }, entry.path),
                        entry.preview
                          ? h('button', {
                            type: 'button', className: 'dshr-run-preview-toggle',
                            onClick: event => {
                              event.preventDefault()
                              event.stopPropagation()
                              setPreviewPath(current => (current === entry.path ? null : entry.path))
                            },
                          }, previewPath === entry.path ? '▾' : '▸')
                          : null,
                        ),
                        previewPath === entry.path && entry.preview
                          ? h('pre', { className: 'dshr-run-preview' }, entry.preview)
                          : null,
                      )),
                    ),
                )
                : null,
            )
            : null,
          notice ? h('div', { className: 'dshr-run-notice' }, notice) : null,
          error ? h('div', { className: 'dshr-run-error' }, error) : null,
        ),
      )
    }

    function PhaseCard(props) {
      const { t, rect, aiTitle, dim, selected, canMerge, canSplit, onSelect, onDrill, onMerge, onSplit, onDragStart, dragging, dropTarget, flashLabel, dragOffset } = props
      const phase = rect.phase
      const operations = ['read', 'edit', 'command', 'web', 'agent', 'other'].filter(key => phase.counts[key] > 0)
      const title = typeof aiTitle === 'string' && aiTitle.trim() !== '' ? aiTitle.trim() : phaseLabel(t, phase)
      return h('div', {
        className: 'dshr-phase-card',
        'data-dim': dim ? 'true' : 'false',
        'data-selected': selected ? 'true' : 'false',
        'data-dragging': dragging ? 'true' : 'false',
        'data-drop': dropTarget ? 'true' : 'false',
        'data-flash': flashLabel ? 'true' : 'false',
        style: {
          left: rect.x, top: rect.y, width: rect.w, height: rect.h,
          ...(dragging && dragOffset ? { transform: `translate(${dragOffset.dx}px, ${dragOffset.dy}px) scale(1.02)` } : null),
        },
      },
      h('button', {
        type: 'button',
        className: 'dshr-phase-main',
        onClick: onSelect,
        onPointerDown: event => onDragStart(event, rect),
        'aria-label': `${t('phase.badge')} ${phase.index + 1}: ${title} — ${t('phase.inspect')}`,
      },
      h('div', { className: 'dshr-phase-head' },
        h('span', { className: 'dshr-phase-index' }, `${t('phase.badge')} ${phase.index + 1}`),
        typeof aiTitle === 'string' && aiTitle.trim() !== '' ? h('span', { className: 'dshr-badge' }, 'AI') : null,
        flashLabel ? h('span', { className: 'dshr-badge dshr-flash-badge' }, flashLabel) : null,
        h('span', { className: 'dshr-phase-time' }, `${phase.steps} ${t('health.steps')} · ${fmtDuration(phase.duration)}`),
      ),
      h('div', { className: 'dshr-phase-title' }, title),
      phase.narration ? h('div', { className: 'dshr-phase-sub' }, clipText(phase.narration, 80)) : null,
      h('div', { className: 'dshr-phase-stats' },
        operations.map(key => h('span', { key, className: 'dshr-phase-ops' },
          h(Icon, { kind: kindForBucket(key), size: 12 }),
          `${t(`phase.${key}`)}×${phase.counts[key]}`,
        )),
        phase.maxParallel > 1
          ? h('span', { className: 'dshr-badge dshr-parallel-badge', title: t('phase.parallelPeak').replace('{n}', phase.maxParallel) }, `⇉ ${phase.maxParallel}`)
          : null,
        phase.errors > 0
          ? h('span', { className: 'dshr-badge', style: { color: 'var(--dsw-alias-state-error-primary, #c62828)' } }, `${t('health.errors')} ${phase.errors}`)
          : null,
      ),
      phase.fileOps && phase.fileOps.length > 0
        ? h('div', { className: 'dshr-phase-changed' },
          h('span', { className: 'dshr-changed-badge' }, `✎ ${t('file.changed')} ${phase.changedFiles || phase.fileOps.length}`),
          (phase.fileOps.length > 2 ? phase.fileOps.slice(0, 1) : phase.fileOps.slice(0, 2)).map((op, index) => h('span', {
            key: index, className: 'dshr-changed-file', title: fileOpNarrative(t, op, false),
          },
            h('span', { className: 'dshr-file-op', 'data-op': op.kind }, fileOpGlyph(op.kind)),
            h('span', { className: 'dshr-changed-name' }, fileBasename(op.path) || t('file.unknown')),
            h('span', { className: 'dshr-changed-delta' }, fileOpCompact(t, op)),
          )),
          phase.fileOps.length > 2
            ? h('span', { className: 'dshr-group-more', style: { flex: 'none' } }, `+${phase.fileOps.length - 1}`)
            : null,
        )
        : phase.files.length > 0 ? h('div', { className: 'dshr-phase-files' }, phase.files.map(fileBasename).join(' · ')) : null,
      ),
      h('div', { className: 'dshr-phase-actions' },
        h('button', {
          type: 'button', className: 'dshr-mini-btn', disabled: !canMerge,
          onClick: onMerge, 'aria-label': t('phase.merge'),
        }, `‹ ${t('phase.merge')}`),
        h('button', {
          type: 'button', className: 'dshr-mini-btn', disabled: !canSplit,
          onClick: onSplit, 'aria-label': t('phase.split'),
        }, t('phase.split')),
        h('button', {
          type: 'button', className: 'dshr-mini-btn dshr-phase-open-btn', onClick: onDrill,
          'aria-label': `${t('phase.openSteps')} ${phase.index + 1}`,
        }, `${t('phase.openSteps')} →`),
      ),
      )
    }

    function ReplayView(props) {
      const t = typeof props.t === 'function' ? props.t : fallbackT
      const requestAiTitles = typeof props.aiTitles === 'function' ? props.aiTitles : null
      const requestRun = typeof props.runCommand === 'function' ? props.runCommand : null
      const useProjection = props.useProjection
      const graph = typeof useProjection === 'function' ? useProjection('replayGraph') : undefined
      const nodes = graph && Array.isArray(graph.nodes) ? graph.nodes : EMPTY_NODES

      const turns = React.useMemo(() => buildTurns(nodes), [nodes])
      const [turnNumber, setTurnNumber] = React.useState(null)
      const [selectedKey, setSelectedKey] = React.useState(null)
      const [selectedSeq, setSelectedSeq] = React.useState(null)
      const [detailed, setDetailed] = React.useState(false)
      const [reveal, setReveal] = React.useState(null)
      const [overviewReveal, setOverviewReveal] = React.useState(null)
      const [playing, setPlaying] = React.useState(false)
      const [playSpeed, setPlaySpeed] = React.useState(() => {
        try {
          const raw = window.localStorage.getItem('dshr-play-speed')
          const value = Number(raw)
          if ([1, 2, 4, 8].includes(value)) return value
        } catch {
          // localStorage unavailable: keep the default accelerated speed
        }
        return 4
      })
      const [viewport, setViewport] = React.useState({ x: 0, y: 0, scale: 1 })
      const [stageSize, setStageSize] = React.useState({ width: 0, height: 0 })
      const [keyIndex, setKeyIndex] = React.useState(0)
      const [segmentIndex, setSegmentIndex] = React.useState(0)
      const [focusPhase, setFocusPhase] = React.useState(null)
      const [boundaries, setBoundaries] = React.useState(null)
      const [aiTitleList, setAiTitleList] = React.useState(null)
      const [aiLoading, setAiLoading] = React.useState(false)
      const [aiError, setAiError] = React.useState(null)
      const [turnbarExpanded, setTurnbarExpanded] = React.useState(false)
      const [turnbarHeight, setTurnbarHeight] = React.useState(132)
      const [searchQuery, setSearchQuery] = React.useState('')
      const [turnFilter, setTurnFilter] = React.useState('all')
      const [historyOpen, setHistoryOpen] = React.useState(false)
      const [filesOpen, setFilesOpen] = React.useState(false)
      const [continueTarget, setContinueTarget] = React.useState(null)
      const [filesPos, setFilesPos] = React.useState(null)
      const [filesDragging, setFilesDragging] = React.useState(false)
      const [visibleWindow, setVisibleWindow] = React.useState(null)
      const [hoverTip, setHoverTip] = React.useState(null)
      const [panelPos, setPanelPos] = React.useState(null)
      const [panelDragging, setPanelDragging] = React.useState(false)
      const [phaseDrag, setPhaseDrag] = React.useState(null)
      const [viewEpoch, setViewEpoch] = React.useState(0)
      const [flash, setFlash] = React.useState(null)
      const [toast, setToast] = React.useState(null)
      const panelDragRef = React.useRef(null)
      const filesDragRef = React.useRef(null)
      const turnbarRef = React.useRef(null)
      const searchRef = React.useRef(null)
      const turncardsRef = React.useRef(null)
      const miniRef = React.useRef(null)
      const phaseDragRef = React.useRef(null)
      const suppressPhaseClick = React.useRef(false)
      const stageRef = React.useRef(null)
      const rootRef = React.useRef(null)
      const dragRef = React.useRef(null)
      const framedRef = React.useRef(null)
      const turnRef = React.useRef(null)
      const [dragging, setDragging] = React.useState(false)

      /** Per-input stats used by the history filters and badges. */
      const turnStats = React.useMemo(() => {
        const map = new Map()
        for (const turn of turns) {
          const rounds = roundsOf(turn)
          let errors = 0
          let maxParallel = 1
          const files = new Set()
          for (const round of rounds) {
            maxParallel = Math.max(maxParallel, round.tools.length)
            for (const tool of round.tools) {
              if (tool.result && tool.result.status === 'error') errors += 1
              const args = argsOf(tool.call)
              const op = fileOpOf(tool.call.title, args, tool.call.detail && tool.call.detail.args)
              if (op && op.path) files.add(op.path)
              else if (args && typeof args.command === 'string') {
                for (const inferred of bashFileOps(args.command)) if (inferred.path) files.add(inferred.path)
              }
            }
          }
          map.set(turn.turn, { errors, files: files.size, maxParallel, steps: rounds.length })
        }
        return map
      }, [turns])

      const searchTerm = searchQuery.trim()
      const visibleTurns = React.useMemo(() => {
        const query = searchTerm.toLowerCase()
        return turns.filter((turn, index) => {
          if (turnFilter === 'recent' && index < turns.length - 20) return false
          const stats = turnStats.get(turn.turn) || { errors: 0, files: 0, maxParallel: 1 }
          if (turnFilter === 'errors' && !(stats.errors > 0)) return false
          if (turnFilter === 'files' && !(stats.files > 0)) return false
          if (turnFilter === 'parallel' && !(stats.maxParallel > 1)) return false
          if (query !== '' && !String(turn.prompt || '').toLowerCase().includes(query)) return false
          return true
        })
      }, [turns, turnStats, turnFilter, searchTerm])

      const visibleGroups = React.useMemo(() => {
        const groups = []
        for (const turn of visibleTurns) {
          const ts = typeof turn.start === 'number' ? turn.start : null
          const key = ts === null ? 'unknown' : dayKey(ts)
          if (groups.length === 0 || groups[groups.length - 1].key !== key) {
            groups.push({ key, label: ts === null ? '' : dayLabel(t, ts), turns: [] })
          }
          groups[groups.length - 1].turns.push(turn)
        }
        return groups
      }, [visibleTurns, t])

      const miniDots = turns.map((turn, index) => {
        const stats = turnStats.get(turn.turn) || { errors: 0, files: 0, maxParallel: 1 }
        return { turn, index, stats }
      })

      const visibleTurnSet = React.useMemo(
        () => new Set(visibleTurns.map(turn => turn.turn)),
        [visibleTurns],
      )

      /** Calendar-day boundaries for the timeline ticks. */
      const dayTicks = React.useMemo(() => {
        const ticks = []
        let previousKey = null
        turns.forEach((turn, index) => {
          const ts = typeof turn.start === 'number' ? turn.start : null
          if (ts === null) return
          const key = dayKey(ts)
          if (previousKey !== null && key !== previousKey) {
            ticks.push({ index, label: dayLabel(t, ts) })
          }
          previousKey = key
        })
        return ticks
      }, [turns, t])

      const windowBand = React.useMemo(() => {
        if (!visibleWindow || turns.length === 0) return null
        const startIndex = turns.findIndex(turn => turn.turn === visibleWindow.start)
        const endIndex = turns.findIndex(turn => turn.turn === visibleWindow.end)
        if (startIndex < 0 || endIndex < 0) return null
        return {
          left: `${(startIndex / turns.length) * 100}%`,
          width: `${((endIndex - startIndex + 1) / turns.length) * 100}%`,
        }
      }, [visibleWindow, turns])

      /** Remember the input-history height/expanded state across mounts and tab switches. */
      const persistTurnbar = next => {
        try {
          window.localStorage.setItem('dshr-turnbar', JSON.stringify(next))
        } catch {
          // localStorage unavailable: the strip still works for this mount
        }
      }
      React.useEffect(() => {
        try {
          const raw = window.localStorage.getItem('dshr-turnbar')
          if (!raw) return
          const parsed = JSON.parse(raw)
          if (typeof parsed.height === 'number') setTurnbarHeight(Math.min(420, Math.max(64, parsed.height)))
          if (parsed.expanded) setTurnbarExpanded(true)
        } catch {
          // ignore malformed stored state
        }
      }, [])

      const turnbarMaxHeight = turnbarExpanded ? turnbarHeight : 132
      const toggleTurnbar = () => {
        if (turnbarExpanded) {
          setTurnbarExpanded(false)
          persistTurnbar({ expanded: false, height: turnbarHeight })
          return
        }
        const next = Math.max(turnbarHeight, 320)
        setTurnbarHeight(next)
        setTurnbarExpanded(true)
        persistTurnbar({ expanded: true, height: next })
      }
      const startTurnbarResize = event => {
        if (event.button !== 0) return
        event.preventDefault()
        event.stopPropagation()
        if (event.currentTarget && typeof event.currentTarget.focus === 'function') event.currentTarget.focus()
        const wrap = turnbarRef.current
        if (!wrap) return
        const startY = event.clientY
        const startHeight = wrap.clientHeight
        let latest = startHeight
        const maxHeight = () => Math.min(640, Math.max(220, window.innerHeight * 0.55))
        const move = moveEvent => {
          latest = Math.min(maxHeight(), Math.max(64, startHeight + moveEvent.clientY - startY))
          setTurnbarHeight(Math.round(latest))
          setTurnbarExpanded(latest > 140)
        }
        const up = () => {
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', up)
          persistTurnbar({ expanded: latest > 140, height: Math.round(latest) })
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
      }
      const onTurnbarGripKey = event => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
        event.preventDefault()
        const next = Math.min(640, Math.max(64, turnbarHeight + (event.key === 'ArrowDown' ? 24 : -24)))
        setTurnbarHeight(next)
        setTurnbarExpanded(next > 140)
        persistTurnbar({ expanded: next > 140, height: next })
      }

      /** Align the conversation scrollport with this view's top on mount. */
      React.useEffect(() => {
        const root = rootRef.current
        if (!root) return
        const scroller = typeof root.closest === 'function' ? root.closest('[data-conversation-scroll]') : null
        if (scroller) scroller.scrollTop = 0
        if (typeof root.scrollIntoView === 'function') root.scrollIntoView({ block: 'start' })
      }, [props.sessionId])

      const defaultTurn = turns.length > 0 ? turns[turns.length - 1].turn : null
      React.useEffect(() => {
        if (turns.length === 0) return
        if (!turns.some(turn => turn.turn === turnNumber)) setTurnNumber(defaultTurn)
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [turns.length, defaultTurn])
      const activeTurnNumber = turnNumber !== null && turns.some(turn => turn.turn === turnNumber) ? turnNumber : defaultTurn
      const activeTurn = turns.find(turn => turn.turn === activeTurnNumber) || null

      const rounds = React.useMemo(() => (activeTurn ? roundsOf(activeTurn) : []), [activeTurn])
      const descriptors = React.useMemo(() => rounds.map((round, index) => describeRound(round, index)), [rounds])
      const autoBounds = React.useMemo(() => autoBoundaries(descriptors), [descriptors])
      const activeBounds = boundaries === null ? autoBounds : boundaries
      const phases = React.useMemo(() => phasesFromBoundaries(descriptors, activeBounds), [descriptors, activeBounds])
      const health = React.useMemo(() => summarizeTurn(activeTurn, descriptors), [activeTurn, descriptors])
      const turnFileList = React.useMemo(() => {
        const map = new Map()
        const phaseOfRound = new Map()
        for (const phase of phases) {
          for (let index = phase.start; index < phase.end; index += 1) phaseOfRound.set(index, phase.index)
        }
        descriptors.forEach((descriptor, roundIndex) => {
          for (const op of descriptor.fileOps || []) {
            const key = op.path || `unknown:${roundIndex}`
            const entry = map.get(key) || {
              path: op.path || '', kinds: new Set(), added: 0, removed: 0, count: 0,
              phases: new Set(), firstRound: roundIndex,
            }
            entry.kinds.add(op.kind)
            entry.added += op.added || 0
            entry.removed += op.removed || 0
            entry.count += 1
            const phaseIndex = phaseOfRound.get(roundIndex)
            if (typeof phaseIndex === 'number') entry.phases.add(phaseIndex)
            map.set(key, entry)
          }
        })
        const files = [...map.values()].map(entry => ({
          ...entry,
          kind: entry.kinds.has('create') ? 'create'
            : entry.kinds.has('delete') ? 'delete'
              : entry.kinds.has('modify') ? 'modify' : 'write',
          phases: [...entry.phases].sort((a, b) => a - b),
        })).sort((a, b) => (a.firstRound - b.firstRound) || a.path.localeCompare(b.path))
        const added = files.reduce((sum, entry) => sum + entry.added, 0)
        const removed = files.reduce((sum, entry) => sum + entry.removed, 0)
        return { files, added, removed }
      }, [descriptors, phases])
      const answerInfo = React.useMemo(() => lastAssistantRound(rounds), [rounds])
      const overviewLayout = React.useMemo(
        () => (activeTurn ? layoutOverview(activeTurn, phases, answerInfo.round, answerInfo.index) : null),
        [activeTurn, phases, answerInfo],
      )

      const focus = focusPhase !== null && focusPhase.start < rounds.length ? focusPhase : null
      const detailRounds = React.useMemo(() => (focus ? rounds.slice(focus.start, focus.end) : []), [rounds, focus])
      const detailSegments = React.useMemo(() => chunkRounds(detailRounds), [detailRounds])
      const detailSegmentIndex = detailSegments.length === 0 ? 0 : Math.min(segmentIndex, detailSegments.length - 1)
      const detailSegment = detailSegments[detailSegmentIndex] || null
      const finalRoundIndex = React.useMemo(() => {
        for (let index = rounds.length - 1; index >= 0; index -= 1) {
          if (rounds[index].assistant) return index
        }
        return null
      }, [rounds])
      const detailLayout = React.useMemo(
        () => (focus && activeTurn && detailSegment
          ? layoutTurn(activeTurn, detailSegment.rounds, focus.start + detailSegment.start, false, finalRoundIndex)
          : null),
        [focus, activeTurn, detailSegment, finalRoundIndex],
      )
      /**
       * Continue card numbering across detail segments so #1 is always the
       * first card of the phase, not each page's first card.
       */
      const detailOrderBase = React.useMemo(() => {
        if (!focus) return 0
        let count = 0
        for (let index = 0; index < detailSegmentIndex; index += 1) {
          const segment = detailSegments[index]
          for (const round of segment.rounds) {
            count += 1
            if (round.tools.length > 0) count += round.tools.length > 3 ? 1 : round.tools.length
          }
        }
        return count
      }, [focus, detailSegments, detailSegmentIndex])
      const layout = focus ? detailLayout : overviewLayout
      const total = layout ? layout.sequenceIndex.size : 0
      const revealed = reveal === null ? total : reveal

      /** A different turn starts from a clean slate. */
      React.useEffect(() => {
        if (activeTurnNumber === null) return
        if (turnRef.current === activeTurnNumber) return
        turnRef.current = activeTurnNumber
        setBoundaries(null)
        setAiTitleList(null)
        setAiError(null)
        setFocusPhase(null)
        setSegmentIndex(0)
        setReveal(null)
        setOverviewReveal(null)
        setPlaying(false)
        setSelectedKey(null)
        setKeyIndex(0)
        setPanelPos(null)
        setPanelDragging(false)
        setFilesOpen(false)
        setFilesPos(null)
        setPhaseDrag(null)
        setViewEpoch(value => value + 1)
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [activeTurnNumber])

      React.useEffect(() => {
        if (!flash) return undefined
        const timer = setTimeout(() => setFlash(null), 950)
        return () => clearTimeout(timer)
      }, [flash])

      React.useEffect(() => {
        if (!toast) return undefined
        const timer = setTimeout(() => setToast(null), 1600)
        return () => clearTimeout(timer)
      }, [toast])

      React.useEffect(() => {
        const stage = stageRef.current
        if (!stage) return undefined
        const update = () => setStageSize({ width: stage.clientWidth, height: stage.clientHeight })
        update()
        if (typeof ResizeObserver !== 'function') return undefined
        const observer = new ResizeObserver(update)
        observer.observe(stage)
        return () => observer.disconnect()
      }, [])

      const applyViewport = React.useCallback(next => setViewport(next), [])

      const frameCurrent = React.useCallback(() => {
        const stage = stageRef.current
        if (!stage || !layout) return
        const width = stage.clientWidth
        const height = stage.clientHeight
        const raw = Math.min(width / layout.width, height / layout.height)
        const scale = Math.min(1.05, Math.max(0.85, raw))
        const anchor = layout.byKey.get('user') || layout.cards[0]
        if (anchor) {
          applyViewport({
            scale,
            x: Math.max(60, width * 0.18 - (anchor.x + anchor.w / 2) * scale),
            y: height * 0.45 - (anchor.y + anchor.h / 2) * scale,
          })
        } else {
          applyViewport({ scale, x: 60, y: 60 })
        }
      }, [layout, applyViewport])

      React.useEffect(() => {
        if (detailed || !layout || stageSize.width === 0) return
        const key = `${activeTurnNumber}:${viewEpoch}:${focus ? `${focus.start}-${focus.end}:${detailSegmentIndex}` : 'overview'}`
        if (framedRef.current === key) return
        framedRef.current = key
        frameCurrent()
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [layout, detailed, stageSize.width, activeTurnNumber, focus, detailSegmentIndex, viewEpoch])

      const centerOn = React.useCallback(rect => {
        const stage = stageRef.current
        if (!stage || !rect) return
        const width = stage.clientWidth
        const height = stage.clientHeight
        setViewport(current => {
          const scale = Math.max(current.scale, 0.8)
          return {
            scale,
            x: width / 2 - (rect.x + rect.w / 2) * scale,
            y: height / 2 - (rect.y + rect.h / 2) * scale,
          }
        })
      }, [])

      const fitAll = () => {
        const stage = stageRef.current
        if (!stage || !layout) return
        const width = stage.clientWidth
        const height = stage.clientHeight
        const scale = Math.min(1.25, Math.max(0.1, Math.min(width / layout.width, height / layout.height)))
        applyViewport({ scale, x: (width - layout.width * scale) / 2, y: (height - layout.height * scale) / 2 })
      }

      const zoomBy = factor => {
        const stage = stageRef.current
        if (!stage) return
        const centerX = stage.clientWidth / 2
        const centerY = stage.clientHeight / 2
        setViewport(current => {
          const scale = Math.min(2.4, Math.max(0.1, current.scale * factor))
          const ratio = scale / current.scale
          return { scale, x: centerX - ratio * (centerX - current.x), y: centerY - ratio * (centerY - current.y) }
        })
      }

      React.useEffect(() => {
        const stage = stageRef.current
        if (!stage) return undefined
        const onWheel = event => {
          const target = event.target
          if (target && target.closest && target.closest('.dshr-panel, .dshr-detail-overlay')) return
          event.preventDefault()
          const rect = stage.getBoundingClientRect()
          const pointerX = event.clientX - rect.left
          const pointerY = event.clientY - rect.top
          setViewport(current => {
            const factor = Math.exp(-event.deltaY * 0.0016)
            const scale = Math.min(2.4, Math.max(0.1, current.scale * factor))
            const ratio = scale / current.scale
            return { scale, x: pointerX - ratio * (pointerX - current.x), y: pointerY - ratio * (pointerY - current.y) }
          })
        }
        stage.addEventListener('wheel', onWheel, { passive: false })
        return () => stage.removeEventListener('wheel', onWheel)
      }, [detailed])

      const panelPosedKey = React.useRef(null)

      /** Default panel spot: beside the card that was clicked (fallback bottom-right). */
      const panelPositionNear = React.useCallback(rect => {
        const stage = stageRef.current
        if (!stage || !rect) return null
        const stageWidth = stage.clientWidth
        const stageHeight = stage.clientHeight
        const panelWidth = 390
        const panelHeight = Math.min(400, Math.max(200, stageHeight * 0.62))
        const cardLeft = viewport.x + rect.x * viewport.scale
        const cardRight = viewport.x + (rect.x + rect.w) * viewport.scale
        const cardTop = viewport.y + rect.y * viewport.scale
        let x = cardRight + 14
        if (x + panelWidth > stageWidth - 8) x = cardLeft - panelWidth - 14
        if (x < 8) x = 8
        const y = Math.min(Math.max(8, cardTop), Math.max(8, stageHeight - panelHeight - 8))
        return { x, y }
      }, [viewport])

      React.useEffect(() => {
        if (detailed) {
          if (selectedSeq === null) {
            panelPosedKey.current = null
            setPanelPos(null)
            return
          }
          if (panelPosedKey.current === `raw:${selectedSeq}`) return
          panelPosedKey.current = `raw:${selectedSeq}`
          const stage = stageRef.current
          setPanelPos(current => current || {
            x: Math.max(8, (stage ? stage.clientWidth : 900) - 406),
            y: Math.max(8, (stage ? stage.clientHeight : 500) - 340),
          })
          return
        }
        if (selectedKey === null) {
          panelPosedKey.current = null
          setPanelPos(null)
          return
        }
        if (panelPosedKey.current === selectedKey) return
        panelPosedKey.current = selectedKey
        const rect = layout && layout.byKey.get(selectedKey)
        const near = rect ? panelPositionNear(rect) : null
        if (near) {
          setPanelPos(near)
          return
        }
        const stage = stageRef.current
        setPanelPos({
          x: Math.max(8, (stage ? stage.clientWidth : 900) - 406),
          y: Math.max(8, (stage ? stage.clientHeight : 500) - 340),
        })
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [selectedKey, selectedSeq, detailed, layout])

      /** Panel dragging: header pointerdown moves the floating panel. */
      const startPanelDrag = event => {
        if (event.button !== 0) return
        event.preventDefault()
        event.stopPropagation()
        const stage = stageRef.current
        const base = panelPos || {
          x: Math.max(8, (stage ? stage.clientWidth : 900) - 406),
          y: Math.max(8, (stage ? stage.clientHeight : 500) - 340),
        }
        panelDragRef.current = { startX: event.clientX, startY: event.clientY, x: base.x, y: base.y }
        setPanelPos(base)
        setPanelDragging(true)
      }
      React.useEffect(() => {
        if (!panelDragging) return undefined
        const move = event => {
          const drag = panelDragRef.current
          const stage = stageRef.current
          if (!drag || !stage) return
          const maxX = Math.max(4, stage.clientWidth - 140)
          const maxY = Math.max(4, stage.clientHeight - 60)
          setPanelPos({
            x: Math.min(Math.max(4, drag.x + event.clientX - drag.startX), maxX),
            y: Math.min(Math.max(4, drag.y + event.clientY - drag.startY), maxY),
          })
        }
        const up = () => {
          panelDragRef.current = null
          setPanelDragging(false)
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
        return () => {
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', up)
        }
      }, [panelDragging])

      /** File-changes panel dragging (same pattern as the detail panel). */
      const startFilesDrag = event => {
        if (event.button !== 0) return
        event.preventDefault()
        event.stopPropagation()
        const stage = stageRef.current
        const base = filesPos || {
          x: Math.max(8, (stage ? stage.clientWidth : 900) - 414),
          y: 14,
        }
        filesDragRef.current = { startX: event.clientX, startY: event.clientY, x: base.x, y: base.y }
        setFilesPos(base)
        setFilesDragging(true)
      }
      React.useEffect(() => {
        if (!filesDragging) return undefined
        const move = event => {
          const drag = filesDragRef.current
          const stage = stageRef.current
          if (!drag || !stage) return
          const maxX = Math.max(4, stage.clientWidth - 140)
          const maxY = Math.max(4, stage.clientHeight - 60)
          setFilesPos({
            x: Math.min(Math.max(4, drag.x + event.clientX - drag.startX), maxX),
            y: Math.min(Math.max(4, drag.y + event.clientY - drag.startY), maxY),
          })
        }
        const up = () => {
          filesDragRef.current = null
          setFilesDragging(false)
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
        return () => {
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', up)
        }
      }, [filesDragging])

      /** Overview playback: reveal input → phases → answer. */
      React.useEffect(() => {
        if (!playing || detailed || focus || !overviewLayout) return undefined
        const count = overviewLayout.sequenceIndex.size
        const current = overviewReveal === null ? 0 : overviewReveal
        if (current >= count) {
          setPlaying(false)
          return undefined
        }
        const timer = setTimeout(() => {
          setOverviewReveal(value => (value === null ? 1 : value + 1))
        }, Math.max(60, Math.round(640 / playSpeed)))
        return () => clearTimeout(timer)
      }, [playing, detailed, focus, overviewReveal, overviewLayout, playSpeed])

      /** Detail playback: reveal cards inside the focused phase. */
      React.useEffect(() => {
        if (!playing || detailed || !focus || !detailLayout) return undefined
        if (revealed >= total) {
          setPlaying(false)
          return undefined
        }
        const entry = [...detailLayout.sequenceIndex.entries()].find(([, index]) => index === revealed)
        if (entry) centerOn(detailLayout.byKey.get(entry[0]))
        const timer = setTimeout(() => {
          setReveal(current => {
            const base = current === null ? 0 : current
            return Math.min(total, base + 1)
          })
        }, Math.max(50, Math.round(520 / playSpeed)))
        return () => clearTimeout(timer)
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [playing, detailed, focus, reveal, revealed, total, detailLayout, playSpeed])

      const startPlay = () => {
        if (playing) {
          setPlaying(false)
          return
        }
        setSelectedKey(null)
        if (focus) setReveal(0)
        else setOverviewReveal(0)
        setPlaying(true)
      }

      /**
       * Cycle the playback speed. The view is a story reveal, not a real-time
       * recording, so playback accelerates by default (4x) instead of waiting
       * out the original durations; 1x is kept for a slower read.
       */
      const cyclePlaySpeed = () => {
        const speeds = [1, 2, 4, 8]
        const next = speeds[(speeds.indexOf(playSpeed) + 1) % speeds.length]
        setPlaySpeed(next)
        try {
          window.localStorage.setItem('dshr-play-speed', String(next))
        } catch {
          // localStorage unavailable: the speed still applies to this mount
        }
      }

      const onPointerDown = event => {
        if (event.button !== 0) return
        if (shouldIgnorePan(event.target)) return
        event.preventDefault()
        clearDocumentSelection()
        setSelectedKey(null)
        setPanelPos(null)
        setFilesOpen(false)
        dragRef.current = { pointerX: event.clientX, pointerY: event.clientY, x: viewport.x, y: viewport.y }
        setDragging(true)
        if (stageRef.current && stageRef.current.setPointerCapture) stageRef.current.setPointerCapture(event.pointerId)
      }
      const onPointerMove = event => {
        const drag = dragRef.current
        if (!drag) return
        clearDocumentSelection()
        setViewport(current => ({ scale: current.scale, x: drag.x + (event.clientX - drag.pointerX), y: drag.y + (event.clientY - drag.pointerY) }))
      }
      const endDrag = () => {
        dragRef.current = null
        setDragging(false)
      }

      const turnIndex = turns.findIndex(turn => turn.turn === activeTurnNumber)
      const goTurn = delta => {
        const next = turns[turnIndex + delta]
        if (next) {
          setPlaying(false)
          setTurnNumber(next.turn)
        }
      }

      /** Keyboard shortcuts for the input history (arrows / Home / End / "/" search). */
      React.useEffect(() => {
        const onKeyDown = event => {
          const target = event.target
          const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
          if (typing) {
            if (event.key === 'Escape') {
              setSearchQuery('')
              setHistoryOpen(false)
              if (target.blur) target.blur()
            }
            return
          }
          if (event.metaKey || event.ctrlKey || event.altKey) return
          if (event.key === '/') {
            event.preventDefault()
            if (searchRef.current) searchRef.current.focus()
            return
          }
          if (event.key === 'Escape') {
            setHistoryOpen(false)
            setFilesOpen(false)
            return
          }
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            if (visibleTurns.length === 0) return
            event.preventDefault()
            const delta = event.key === 'ArrowRight' ? 1 : -1
            const currentIndex = visibleTurns.findIndex(turn => turn.turn === activeTurnNumber)
            const start = currentIndex === -1 ? (delta > 0 ? -1 : visibleTurns.length) : currentIndex
            const next = visibleTurns[Math.min(visibleTurns.length - 1, Math.max(0, start + delta))]
            if (next) {
              setPlaying(false)
              setTurnNumber(next.turn)
            }
            return
          }
          if (event.key === 'Home' || event.key === 'End') {
            const next = event.key === 'Home' ? visibleTurns[0] : visibleTurns[visibleTurns.length - 1]
            if (next) {
              event.preventDefault()
              setPlaying(false)
              setTurnNumber(next.turn)
            }
          }
        }
        window.addEventListener('keydown', onKeyDown, true)
        return () => window.removeEventListener('keydown', onKeyDown, true)
      }, [visibleTurns, activeTurnNumber])

      /** Keep the active input card visible inside the history strip. */
      React.useEffect(() => {
        const root = rootRef.current
        if (!root || activeTurnNumber === null) return
        const card = root.querySelector(`.dshr-turncards [data-turn="${activeTurnNumber}"]`)
        if (card && typeof card.scrollIntoView === 'function') card.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }, [activeTurnNumber, visibleTurns.length, turnbarExpanded, detailed])

      /** Measure which input cards sit inside the scroll window, for the mini-timeline band. */
      React.useEffect(() => {
        const el = turncardsRef.current
        if (!el) return undefined
        let frame = 0
        const measure = () => {
          frame = 0
          const containerRect = el.getBoundingClientRect()
          const cards = el.querySelectorAll('[data-turn]')
          let start = null
          let end = null
          cards.forEach(card => {
            const rect = card.getBoundingClientRect()
            if (rect.bottom <= containerRect.top || rect.top >= containerRect.bottom) return
            const turn = Number(card.getAttribute('data-turn'))
            if (Number.isNaN(turn)) return
            if (start === null) start = turn
            end = turn
          })
          setVisibleWindow(start === null ? null : { start, end })
        }
        const schedule = () => {
          if (frame !== 0) return
          frame = window.requestAnimationFrame(measure)
        }
        measure()
        el.addEventListener('scroll', schedule, { passive: true })
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null
        if (observer) observer.observe(el)
        window.addEventListener('resize', schedule)
        return () => {
          el.removeEventListener('scroll', schedule)
          if (observer) observer.disconnect()
          window.removeEventListener('resize', schedule)
          if (frame !== 0) window.cancelAnimationFrame(frame)
        }
      }, [visibleTurns, turnbarMaxHeight, turnbarExpanded])

      /** Keep the active dot visible inside the scrollable mini timeline. */
      React.useEffect(() => {
        const mini = miniRef.current
        if (!mini || activeTurnNumber === null) return
        const dot = mini.querySelector(`[data-mini-turn="${activeTurnNumber}"]`)
        if (!dot) return
        const left = dot.offsetLeft
        const right = left + dot.offsetWidth
        if (left < mini.scrollLeft + 14 || right > mini.scrollLeft + mini.clientWidth - 14) {
          mini.scrollLeft = Math.max(0, left - mini.clientWidth / 2)
        }
      }, [activeTurnNumber, turns.length])

      const drillPhase = phase => {
        setPlaying(false)
        setSelectedKey(null)
        setReveal(null)
        setSegmentIndex(0)
        setKeyIndex(0)
        setFocusPhase({ index: phase.index, start: phase.start, end: phase.end })
      }

      const backToOverview = () => {
        setPlaying(false)
        setSelectedKey(null)
        setFocusPhase(null)
        setSegmentIndex(0)
      }

      const applyBoundaries = next => {
        const same = next.length === autoBounds.length && next.every((value, index) => value === autoBounds[index])
        setBoundaries(same ? null : next)
        setAiError(null)
        setFocusPhase(null)
        setPlaying(false)
        setSelectedKey(null)
      }

      /** Flash the surviving card + show a toast so a merge/split is unmistakable. */
      const announce = (starts, label, toastText) => {
        setFlash({ starts, label })
        setToast({ text: toastText, id: Date.now() })
      }

      const mergePhase = index => {
        const phase = phases[index]
        if (!phase || index === 0) return
        const survivorStart = phases[index - 1].start
        const removedStart = phase.start
        applyBoundaries(activeBounds.filter(value => value !== removedStart))
        keepMergedTitle(survivorStart, removedStart)
        announce([survivorStart], t('phase.merged'), t('toast.merged'))
      }

      /** Preserve (and combine) AI titles across a merge keyed by phase start. */
      const keepMergedTitle = (survivorStart, removedStart) => {
        setAiTitleList(current => {
          if (!current) return current
          const merged = combineTitles(current[survivorStart], current[removedStart])
          if (!merged) return current
          const next = { ...current, [survivorStart]: merged }
          delete next[removedStart]
          return next
        })
      }

      const splitPhase = index => {
        const phase = phases[index]
        if (!phase || phase.end - phase.start < 2) return
        const mid = phase.start + Math.floor((phase.end - phase.start) / 2)
        applyBoundaries([...activeBounds, mid].sort((a, b) => a - b))
        announce([phase.start, mid], t('phase.splitDone'), t('toast.split'))
      }

      const resetPhases = () => {
        setBoundaries(null)
        setAiTitleList(null)
        setAiError(null)
        setFocusPhase(null)
        setPlaying(false)
      }

      /** 复位：only re-frames the viewport (keeps phases, AI titles, selection). */
      const resetView = () => setViewEpoch(value => value + 1)

      /** 恢复默认：drop manual phase edits + AI titles, close panels, re-frame. */
      const restoreDefaults = () => {
        setBoundaries(null)
        setAiTitleList(null)
        setAiError(null)
        setFocusPhase(null)
        setSegmentIndex(0)
        setPlaying(false)
        setSelectedKey(null)
        setPanelPos(null)
        setFlash(null)
        setToast(null)
        setViewEpoch(value => value + 1)
      }

      /** Drag a phase card onto an adjacent phase to merge them. */
      const startPhaseDrag = (event, rect) => {
        if (event.button !== 0) return
        if (event.target.closest && event.target.closest('.dshr-mini-btn')) return
        event.preventDefault()
        clearDocumentSelection()
        const drag = { index: rect.phase.index, startX: event.clientX, startY: event.clientY, moved: false, targetIndex: null }
        phaseDragRef.current = drag
        setPhaseDrag({ index: drag.index, targetIndex: null, moved: false, dx: 0, dy: 0 })
        const move = moveEvent => {
          if (!drag.moved && Math.hypot(moveEvent.clientX - drag.startX, moveEvent.clientY - drag.startY) > 6) drag.moved = true
          const dx = (moveEvent.clientX - drag.startX) / (viewport.scale || 1)
          const dy = (moveEvent.clientY - drag.startY) / (viewport.scale || 1)
          let targetIndex = null
          const stage = stageRef.current
          if (drag.moved && stage && overviewLayout) {
            const stageRect = stage.getBoundingClientRect()
            const worldX = (moveEvent.clientX - stageRect.left - viewport.x) / viewport.scale
            const worldY = (moveEvent.clientY - stageRect.top - viewport.y) / viewport.scale
            for (const card of overviewLayout.cards) {
              if (card.type !== 'phase') continue
              if (card.x <= worldX && worldX <= card.x + card.w && card.y <= worldY && worldY <= card.y + card.h) {
                const candidate = card.phase.index
                if (Math.abs(candidate - drag.index) === 1) targetIndex = candidate
                break
              }
            }
          }
          drag.targetIndex = targetIndex
          setPhaseDrag({ index: drag.index, targetIndex, moved: drag.moved, dx, dy })
        }
        const up = () => {
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', up)
          phaseDragRef.current = null
          setPhaseDrag(null)
          if (!drag.moved) {
            setPlaying(false)
            setSelectedKey(`phase:${drag.index}`)
            return
          }
          suppressPhaseClick.current = true
          setTimeout(() => { suppressPhaseClick.current = false }, 0)
          if (typeof drag.targetIndex === 'number') {
            const earlierStart = phases[Math.min(drag.index, drag.targetIndex)].start
            const later = phases[Math.max(drag.index, drag.targetIndex)]
            if (later) {
              setPlaying(false)
              setSelectedKey(null)
              applyBoundaries(activeBounds.filter(value => value !== later.start))
              keepMergedTitle(earlierStart, later.start)
              announce([earlierStart], t('phase.merged'), t('toast.merged'))
              setViewEpoch(value => value + 1)
            }
          }
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
      }

      const generateAiTitles = async () => {
        if (!requestAiTitles || aiLoading || phases.length === 0) return
        setAiError(null)
        setAiLoading(true)
        try {
          const payload = {
            locale: t('card.you') === '你' ? 'zh' : 'en',
            prompt: activeTurn ? activeTurn.prompt : '',
            phases: phases.map(phase => ({
              index: phase.index,
              bucket: phase.bucket,
              steps: phase.steps,
              range: [phase.start, phase.end],
              narration: clipText(phase.narration, 160),
              counts: phase.counts,
              files: phase.files.slice(0, 3),
              errors: phase.errors,
            })),
          }
          const titles = await requestAiTitles(payload)
          if (!Array.isArray(titles)) throw new Error(t('ai.failed'))
          const keyed = {}
          phases.forEach((phase, index) => {
            const title = typeof titles[index] === 'string' ? titles[index].trim() : ''
            if (title !== '') keyed[phase.start] = title
          })
          if (Object.keys(keyed).length === 0) throw new Error(t('ai.failed'))
          setAiTitleList(keyed)
        } catch (error) {
          setAiError(error && error.message ? error.message : String(error))
        } finally {
          setAiLoading(false)
        }
      }

      const keypoints = detailLayout ? detailLayout.keypoints : []
      const safeKeyIndex = keypoints.length === 0 ? 0 : Math.min(keyIndex, keypoints.length - 1)
      const jumpKey = index => {
        if (index < 0) {
          if (detailSegmentIndex > 0) setSegmentIndex(detailSegmentIndex - 1)
          return
        }
        if (index >= keypoints.length) {
          if (detailSegmentIndex < detailSegments.length - 1) setSegmentIndex(detailSegmentIndex + 1)
          return
        }
        const next = Math.min(keypoints.length - 1, Math.max(0, index))
        setKeyIndex(next)
        centerOn(keypoints[next])
        setSelectedKey(keypoints[next].key)
      }

      const detailNodes = React.useMemo(() => {
        if (!detailed || activeTurnNumber === null) return []
        return nodes
          .filter(node => node.turn === activeTurnNumber)
          .slice()
          .sort((a, b) => a.seq - b.seq)
      }, [nodes, detailed, activeTurnNumber])
      const rawNode = detailed && selectedSeq !== null ? detailNodes.find(node => node.seq === selectedSeq) || null : null
      const selectedRect = layout && selectedKey !== null ? layout.byKey.get(selectedKey) || null : null

      const renderDetailCard = rect => {
        const index = detailLayout.sequenceIndex.get(rect.key)
        const dim = playing && index >= revealed
        const selected = selectedKey === rect.key
        const order = typeof index === 'number' ? detailOrderBase + index + 1 : undefined
        const onSelect = () => {
          setPlaying(false)
          setSelectedKey(rect.key)
        }
        if (rect.type === 'user') return h(UserCard, { key: rect.key, t, rect, dim, selected, onSelect, order })
        if (rect.type === 'assistant') return h(AssistantCard, { key: rect.key, t, rect, dim, selected, onSelect, order })
        if (rect.type === 'tool') return h(ToolCard, { key: rect.key, t, rect, dim, selected, onSelect, order })
        return h(ToolGroupCard, { key: rect.key, t, rect, dim, selected, onSelect, order })
      }

      const renderOverviewCard = card => {
        const index = overviewLayout.sequenceIndex.get(card.key)
        const dim = playing && overviewReveal !== null && index >= overviewReveal
        const selected = selectedKey === card.key
        const onSelect = () => {
          setPlaying(false)
          setSelectedKey(card.key)
        }
        if (card.type === 'user') return h(UserCard, { key: card.key, t, rect: card, dim, selected, onSelect })
        if (card.type === 'phase') {
          return h(PhaseCard, {
            key: card.key,
            t,
            rect: card,
            aiTitle: aiTitleList ? aiTitleList[card.phase.start] : undefined,
            dim,
            canMerge: card.phase.index > 0,
            canSplit: card.phase.end - card.phase.start >= 2,
            selected: selectedKey === `phase:${card.phase.index}`,
            dragging: phaseDrag !== null && phaseDrag.moved && phaseDrag.index === card.phase.index,
            dragOffset: phaseDrag !== null && phaseDrag.moved && phaseDrag.index === card.phase.index
              ? { dx: phaseDrag.dx || 0, dy: phaseDrag.dy || 0 }
              : null,
            dropTarget: phaseDrag !== null && phaseDrag.targetIndex === card.phase.index,
            flashLabel: flash && flash.starts.includes(card.phase.start) ? flash.label : undefined,
            onSelect: () => {
              if (suppressPhaseClick.current) {
                suppressPhaseClick.current = false
                return
              }
              setPlaying(false)
              setSelectedKey(`phase:${card.phase.index}`)
            },
            onDrill: () => drillPhase(card.phase),
            onMerge: () => mergePhase(card.phase.index),
            onSplit: () => splitPhase(card.phase.index),
            onDragStart: startPhaseDrag,
          })
        }
        return h(AssistantCard, { key: card.key, t, rect: card, dim, selected, onSelect })
      }

      const hoverTurn = hoverTip ? turns.find(turn => turn.turn === hoverTip.turnNumber) || null : null

      const openTurnContinue = rect => {
        if (!rect || typeof rect.endSeq !== 'number') return
        setPlaying(false)
        setContinueTarget({
          endSeq: rect.endSeq,
          trace: activeTurnNumber,
          turn: (rect.round || 0) + 1,
          phase: focus ? focus.index + 1 : null,
        })
      }

      const focusedPhase = focus ? phases.find(phase => phase.index === focus.index) || null : null
      const focusedTitle = focusedPhase
        ? (aiTitleList && aiTitleList[focusedPhase.start]) || phaseLabel(t, focusedPhase)
        : ''
      const gotoAdjacentPhase = delta => {
        if (!focus) return
        const target = phases.find(phase => phase.index === focus.index + delta)
        if (target) drillPhase(target)
      }
      /**
       * Clicking the current phase crumb: inside a later segment it jumps back to the
       * phase start (segment 1); otherwise it navigates back to the phase overview.
       */
      const jumpToPhaseStart = () => {
        if (!focus) return
        if (detailSegmentIndex > 0) {
          setPlaying(false)
          setSelectedKey(null)
          setSegmentIndex(0)
          setKeyIndex(0)
          setViewEpoch(value => value + 1)
          return
        }
        backToOverview()
      }

      const continueButtons = focus && detailLayout
        ? detailLayout.cards
          .filter(card => card.type !== 'user' && typeof card.endSeq === 'number')
          .map(card => h('button', {
            key: `cont:${card.key}`,
            type: 'button',
            className: 'dshr-continue-float dshr-continue-pill',
            'data-no-pan': 'true',
            'data-placement': card.type === 'group' ? 'head' : 'foot',
            title: `${t('run.continueHere')} · ${t('card.step')} ${card.round + 1}`,
            'aria-label': `${t('run.continueHere')} · ${t('card.step')} ${card.round + 1}`,
            style: card.type === 'group'
              ? { left: card.x + card.w - 72, top: card.y + 6 }
              : { left: card.x + card.w - 72, top: card.y + card.h - 28 },
            onPointerDown: event => {
              // Keep the stage's pan handler from swallowing this click.
              event.stopPropagation()
            },
            onClick: event => {
              event.stopPropagation()
              openTurnContinue(card)
            },
          },
          h('span', { className: 'dshr-continue-icon', 'aria-hidden': true }, '⧉'),
          h('span', null, t('run.continueShort')),
          ))
        : []

      const healthOperations = ['read', 'edit', 'command', 'web', 'agent', 'other'].filter(key => health.counts[key] > 0)

      return h('div', { className: 'dshr-canvas-root', ref: rootRef },
        h('style', null, CSS),
        h('div', { className: 'dshr-topbar' },
          h('div', { className: 'dshr-brand' },
            h('span', { className: 'dshr-brand-title' }, t('head.title')),
            h('span', { className: 'dshr-brand-sub' }, t('head.sub')),
          ),
          h('span', { className: 'dshr-grow' }),
          h('button', {
            type: 'button', className: 'dshr-ctl', disabled: turnIndex <= 0,
            onClick: () => goTurn(-1), 'aria-label': t('ctrl.prevTurn'), title: t('ctrl.prevTurn'),
          }, '‹'),
          h('span', { className: 'dshr-badge' }, turnIndex >= 0 ? `${turnIndex + 1} / ${turns.length}` : '—'),
          h('button', {
            type: 'button', className: 'dshr-ctl', disabled: turnIndex < 0 || turnIndex >= turns.length - 1,
            onClick: () => goTurn(1), 'aria-label': t('ctrl.nextTurn'), title: t('ctrl.nextTurn'),
          }, '›'),
          h('button', {
            type: 'button', className: 'dshr-ctl', 'data-primary': 'true', disabled: detailed,
            onClick: startPlay, 'aria-label': playing ? t('ctrl.stop') : t('ctrl.play'),
          }, playing ? `■ ${t('ctrl.stop')}` : `▶ ${t('ctrl.play')}`),
          h('button', {
            type: 'button', className: 'dshr-ctl', onClick: cyclePlaySpeed,
            title: t('ctrl.speedHint'), 'aria-label': `${t('ctrl.speed')} ${playSpeed}×`,
          }, `${playSpeed}×`),
          h('button', { type: 'button', className: 'dshr-ctl', onClick: fitAll, title: t('ctrl.fit') }, t('ctrl.fit')),
          h('span', { className: 'dshr-badge' }, `${Math.round(viewport.scale * 100)}%`),
          h('button', { type: 'button', className: 'dshr-ctl', onClick: () => zoomBy(1.2), 'aria-label': t('ctrl.zoomIn') }, '+'),
          h('button', { type: 'button', className: 'dshr-ctl', onClick: () => zoomBy(1 / 1.2), 'aria-label': t('ctrl.zoomOut') }, '−'),
          h('button', {
            type: 'button', className: 'dshr-ctl', 'data-active': detailed ? 'true' : 'false',
            onClick: () => { setPlaying(false); setDetailed(value => !value); setSelectedSeq(null); setSelectedKey(null) },
            'aria-pressed': detailed ? 'true' : 'false',
          }, detailed ? t('ctrl.simplified') : t('ctrl.detailed')),
        ),
        h('div', { className: 'dshr-turnbar-wrap', ref: turnbarRef },
          h('div', { className: 'dshr-turnbar-tools-wrap' },
            h('div', { className: 'dshr-turnbar-tools' },
            h('div', { className: 'dshr-turn-search-wrap' },
              h('input', {
                ref: searchRef,
                className: 'dshr-turn-search',
                type: 'search',
                value: searchQuery,
                placeholder: t('turn.search'),
                'aria-label': t('turn.search'),
                onChange: event => setSearchQuery(event.target.value),
                onKeyDown: event => {
                  if (event.key === 'Escape') {
                    setSearchQuery('')
                    if (event.currentTarget && event.currentTarget.blur) event.currentTarget.blur()
                  }
                },
              }),
              searchQuery !== ''
                ? h('button', {
                  type: 'button', className: 'dshr-turn-search-clear',
                  onClick: () => { setSearchQuery(''); if (searchRef.current) searchRef.current.focus() },
                  'aria-label': t('turn.searchClear'),
                }, '✕')
                : null,
            ),
            ['all', 'recent', 'errors', 'files', 'parallel'].map(key => h('button', {
              key,
              type: 'button',
              className: 'dshr-turn-filter',
              'data-active': turnFilter === key ? 'true' : 'false',
              'aria-pressed': turnFilter === key ? 'true' : 'false',
              onClick: () => setTurnFilter(key),
              title: t(`turn.filter.${key}`),
            }, t(`turn.filter.${key}`))),
            h('span', { className: 'dshr-turn-tools-right' },
              h('span', { className: 'dshr-turn-position' },
                t('turn.position')
                  .replace('{current}', String(Math.max(0, turnIndex) + 1))
                  .replace('{total}', String(turns.length)),
              ),
              h('button', {
                type: 'button', className: 'dshr-ctl', disabled: turns.length === 0,
                onClick: () => { if (turns.length > 0) { setPlaying(false); setTurnNumber(turns[turns.length - 1].turn) } },
                title: t('turn.latest'),
              }, t('turn.latest')),
              h('button', {
                type: 'button', className: 'dshr-ctl', disabled: turns.length === 0,
                'data-active': historyOpen ? 'true' : 'false',
                'aria-expanded': historyOpen ? 'true' : 'false',
                onClick: () => setHistoryOpen(value => !value),
                title: t('turn.allInputs'),
              }, t('turn.allInputs')),
              h('button', {
                type: 'button', className: 'dshr-ctl dshr-turnbar-toggle',
                onClick: toggleTurnbar,
                'aria-expanded': turnbarExpanded ? 'true' : 'false',
                title: turnbarExpanded ? t('turnbar.collapse') : t('turnbar.expand'),
              }, turnbarExpanded ? t('turnbar.collapse') : t('turnbar.expand')),
            ),
          ),
            historyOpen && turns.length > 0
              ? h('div', { className: 'dshr-history-drawer', role: 'dialog', 'aria-label': t('turn.allInputs') },
                h('button', {
                  type: 'button', className: 'dshr-history-close',
                  onClick: () => setHistoryOpen(false),
                  'aria-label': t('turn.closeDrawer'),
                }, '✕'),
                visibleTurns.length === 0
                  ? h('div', { className: 'dshr-brand-sub', style: { padding: '6px 8px' } }, t('turn.noMatches'))
                  : visibleGroups.flatMap(group => [
                    h('div', { key: `drawer:${group.key}`, className: 'dshr-turn-group' }, group.label),
                    ...group.turns.map(turn => {
                      const stats = turnStats.get(turn.turn) || { errors: 0, files: 0, maxParallel: 1 }
                      const ts = typeof turn.start === 'number' ? turn.start : null
                      return h('button', {
                        key: turn.turn,
                        type: 'button',
                        className: 'dshr-history-row',
                        'data-active': turn.turn === activeTurnNumber ? 'true' : 'false',
                        onClick: () => { setPlaying(false); setTurnNumber(turn.turn); setHistoryOpen(false) },
                        title: t('turn.drawerHint'),
                      },
                      h('span', { className: 'dshr-history-index' }, `#${turn.turn}`),
                      h('span', { className: 'dshr-history-body' },
                        h('span', { className: 'dshr-history-prompt' }, turn.prompt ? highlightSegments(clipText(turn.prompt, 220), searchTerm) : '—'),
                        h('span', { className: 'dshr-history-meta' },
                          h('span', null, relativeTime(t, ts)),
                          h('span', null, statusText(t, turn.status)),
                          stats.files > 0 ? h('span', null, `${t('turn.badge.files')} ${stats.files}`) : null,
                          stats.errors > 0 ? h('span', null, `${t('turn.badge.errors')} ${stats.errors}`) : null,
                        ),
                      ),
                      )
                    }),
                  ]),
              )
              : null,
          ),
          turns.length === 0
            ? h('div', { className: 'dshr-turncards dshr-turncards-empty' },
              h('span', { className: 'dshr-brand-sub' }, graph ? t('empty.none') : t('empty.loading')),
            )
            : visibleTurns.length === 0
              ? h('div', { className: 'dshr-turncards dshr-turncards-empty' },
                h('span', { className: 'dshr-brand-sub' }, t('turn.noMatches')),
              )
              : h('div', {
                className: 'dshr-turncards',
                role: 'list',
                'aria-label': t('head.history'),
                ref: turncardsRef,
                style: { maxHeight: turnbarMaxHeight },
              }, visibleGroups.flatMap(group => [
                h('div', { key: `group:${group.key}`, className: 'dshr-turn-group' }, group.label),
                ...group.turns.map(turn => {
                  const stats = turnStats.get(turn.turn) || { errors: 0, files: 0, maxParallel: 1 }
                  const ts = typeof turn.start === 'number' ? turn.start : null
                  const duration = ts !== null ? (turn.end ? turn.end - ts : Date.now() - ts) : undefined
                  const active = turn.turn === activeTurnNumber
                  return h('button', {
                    key: turn.turn,
                    type: 'button',
                    className: 'dshr-turncard',
                    role: 'listitem',
                    'data-turn': String(turn.turn),
                    'data-active': active ? 'true' : 'false',
                    'aria-current': active ? 'true' : 'false',
                    onClick: () => { setPlaying(false); setTurnNumber(turn.turn) },
                    title: turn.prompt,
                  },
                  h('span', { className: 'dshr-turncard-head' },
                    h('span', { className: 'dshr-turncard-index' }, `${t('turn.chip')} ${turn.turn}`),
                    h('span', { className: 'dshr-dot ' + (turn.status || 'ok') }),
                    stats.files > 0 ? h('span', { className: 'dshr-turncard-badge', 'data-kind': 'file', title: t('turn.badge.files') }, `✎ ${stats.files}`) : null,
                    stats.errors > 0 ? h('span', { className: 'dshr-turncard-badge', 'data-kind': 'error', title: t('turn.badge.errors') }, `! ${stats.errors}`) : null,
                    stats.maxParallel > 1 ? h('span', { className: 'dshr-turncard-badge', title: t('turn.badge.parallel') }, `⇉ ${stats.maxParallel}`) : null,
                    h('span', { className: 'dshr-turncard-meta' },
                      `${relativeTime(t, ts)}${duration !== undefined ? ` · ${fmtDuration(duration)}` : ''}`,
                    ),
                  ),
                  h('span', { className: 'dshr-turncard-prompt' }, turn.prompt ? highlightSegments(clipText(turn.prompt, 90), searchTerm) : '—'),
                  )
                }),
              ])),
          h('div', {
            className: 'dshr-turn-mini',
            ref: miniRef,
            role: 'navigation',
            'aria-label': t('turn.timeline'),
          },
          h('div', { className: 'dshr-turn-mini-track' },
            windowBand
              ? h('span', {
                className: 'dshr-turn-mini-window',
                style: { left: windowBand.left, width: windowBand.width },
                'aria-hidden': true,
              })
              : null,
            turns.map((turn, index) => {
              const stats = turnStats.get(turn.turn) || { errors: 0, files: 0, maxParallel: 1 }
              const dim = visibleTurnSet.size > 0 && !visibleTurnSet.has(turn.turn)
              const tick = dayTicks.find(entry => entry.index === index)
              return h(React.Fragment, { key: turn.turn },
                tick ? h('span', { className: 'dshr-turn-mini-tick', title: tick.label, 'aria-hidden': true }) : null,
                h('button', {
                  type: 'button',
                  className: 'dshr-turn-mini-dot',
                  'data-mini-turn': String(turn.turn),
                  'data-status': turn.status === 'aborted' ? 'aborted' : stats.errors > 0 ? 'error' : undefined,
                  'data-files': stats.files > 0 ? 'true' : 'false',
                  'data-active': turn.turn === activeTurnNumber ? 'true' : 'false',
                  'data-dim': dim ? 'true' : undefined,
                  'aria-label': `${t('turn.chip')} ${turn.turn}${turn.prompt ? ` ${clipText(turn.prompt, 40)}` : ''}`,
                  'aria-current': turn.turn === activeTurnNumber ? 'true' : undefined,
                  onMouseEnter: event => {
                    const wrap = turnbarRef.current
                    if (!wrap) return
                    const dotRect = event.currentTarget.getBoundingClientRect()
                    const wrapRect = wrap.getBoundingClientRect()
                    setHoverTip({
                      turnNumber: turn.turn,
                      x: dotRect.left - wrapRect.left + dotRect.width / 2,
                      y: dotRect.top - wrapRect.top,
                    })
                  },
                  onMouseLeave: () => setHoverTip(null),
                  onFocus: event => {
                    const wrap = turnbarRef.current
                    if (!wrap) return
                    const dotRect = event.currentTarget.getBoundingClientRect()
                    const wrapRect = wrap.getBoundingClientRect()
                    setHoverTip({
                      turnNumber: turn.turn,
                      x: dotRect.left - wrapRect.left + dotRect.width / 2,
                      y: dotRect.top - wrapRect.top,
                    })
                  },
                  onBlur: () => setHoverTip(null),
                  onClick: () => { setPlaying(false); setTurnNumber(turn.turn) },
                }),
              )
            }),
          ),
          ),
          hoverTurn
            ? h('div', {
              className: 'dshr-turn-tip',
              role: 'tooltip',
              style: { left: hoverTip.x, top: Math.max(24, hoverTip.y - 6) },
            },
            h('div', { className: 'dshr-turn-tip-title' }, hoverTurn.prompt || '—'),
            h('div', { className: 'dshr-turn-tip-meta' },
              h('span', null, `${t('turn.chip')} ${hoverTurn.turn}`),
              h('span', null, relativeTime(t, typeof hoverTurn.start === 'number' ? hoverTurn.start : null)),
              h('span', null, statusText(t, hoverTurn.status)),
              (turnStats.get(hoverTurn.turn) || {}).files > 0
                ? h('span', null, `${t('turn.badge.files')} ${turnStats.get(hoverTurn.turn).files}`)
                : null,
              (turnStats.get(hoverTurn.turn) || {}).errors > 0
                ? h('span', null, `${t('turn.badge.errors')} ${turnStats.get(hoverTurn.turn).errors}`)
                : null,
            ),
            )
            : null,
          h('div', {
            className: 'dshr-turnbar-grip',
            role: 'separator',
            tabIndex: 0,
            'aria-label': t('turnbar.resize'),
            'aria-valuenow': Math.round(turnbarMaxHeight),
            'aria-valuemin': 64,
            'aria-valuemax': 640,
            'aria-orientation': 'horizontal',
            onPointerDown: startTurnbarResize,
            onKeyDown: onTurnbarGripKey,
          }),
        ),
        focus && !detailed
          ? h('div', {
            className: 'dshr-breadcrumb',
            role: 'navigation',
            'aria-label': t('nav.location'),
          },
          h('button', { type: 'button', className: 'dshr-breadcrumb-link', onClick: backToOverview }, `← ${t('nav.back')}`),
          h('span', { className: 'dshr-breadcrumb-sep' }, '›'),
          h('span', { className: 'dshr-breadcrumb-phase' },
            h('button', {
              type: 'button', className: 'dshr-breadcrumb-step',
              disabled: !phases.some(phase => phase.index === focus.index - 1),
              onClick: () => gotoAdjacentPhase(-1),
              'aria-label': t('nav.prev'),
            }, '‹'),
            h('button', {
              type: 'button',
              className: 'dshr-breadcrumb-current',
              onClick: jumpToPhaseStart,
              title: detailSegmentIndex > 0 ? t('nav.phaseStart') : t('nav.phaseBack'),
              'aria-label': `${t('phase.badge')} ${focus.index + 1} · ${detailSegmentIndex > 0 ? t('nav.phaseStart') : t('nav.phaseBack')}`,
            }, `${t('phase.badge')} ${focus.index + 1}`),
            h('button', {
              type: 'button', className: 'dshr-breadcrumb-step',
              disabled: !phases.some(phase => phase.index === focus.index + 1),
              onClick: () => gotoAdjacentPhase(1),
              'aria-label': t('nav.next'),
            }, '›'),
          ),
          focusedTitle ? h('span', { className: 'dshr-breadcrumb-sub', title: focusedTitle }, focusedTitle) : null,
          h('span', { className: 'dshr-breadcrumb-sep' }, '›'),
          h('span', { className: 'dshr-breadcrumb-crumb' }, `${focus.start + 1}–${focus.end} ${t('phase.stepsRange')}`),
          detailSegments.length > 1
            ? h(React.Fragment, null,
              h('span', { className: 'dshr-breadcrumb-sep' }, '›'),
              h('span', { className: 'dshr-breadcrumb-crumb' }, `${t('segment.label')} ${detailSegmentIndex + 1} / ${detailSegments.length}`),
            )
            : null,
          )
          : null,
        !focus && !detailed && activeTurn
          ? h('div', { className: 'dshr-health' },
            graph && graph.truncated
              ? h('span', { className: 'dshr-badge', title: t('head.truncated.title') }, t('head.truncated'))
              : null,
            h('span', { className: 'dshr-health-item' }, t('health.steps'), ' ', h('b', null, String(health.steps))),
            h('span', { className: 'dshr-health-item' }, t('health.time'), ' ', h('b', null, fmtDuration(health.duration)), ' '),
            healthOperations.map(key => h('span', { key, className: 'dshr-health-item' },
              h(Icon, { kind: kindForBucket(key), size: 12 }),
              `${t(`phase.${key}`)}×${health.counts[key]}`,
            )),
            h('span', { className: 'dshr-health-item' }, t('health.files'), ' ', h('b', null, String(health.files))),
            health.fileChanges > 0
              ? h('button', {
                type: 'button',
                className: 'dshr-health-item dshr-health-filechange',
                'data-active': filesOpen ? 'true' : 'false',
                title: t('files.open'),
                onClick: () => setFilesOpen(value => !value),
              }, `✎ ${t('file.changed')} ${health.fileChanges}`)
              : null,
            health.errors > 0
              ? h('span', { className: 'dshr-health-item dshr-health-error' }, t('health.errors'), ' ', h('b', null, String(health.errors)))
              : null,
            h('span', { className: 'dshr-grow' }),
            aiError ? h('span', { className: 'dshr-health-error' }, aiError) : null,
            h('span', { className: 'dshr-brand-sub' }, t('phase.hint')),
            h('button', { type: 'button', className: 'dshr-ctl', onClick: resetView }, t('ctrl.resetView')),
            h('button', { type: 'button', className: 'dshr-ctl', onClick: restoreDefaults }, t('ctrl.restoreDefaults')),
            h('button', {
              type: 'button', className: 'dshr-ctl',
              disabled: aiLoading || phases.length === 0 || !requestAiTitles,
              onClick: generateAiTitles,
            }, aiLoading ? t('ai.loading') : `✨ ${t('ai.button')}`),
          )
          : null,
        focus && !detailed && detailSegments.length > 1
          ? h('div', { className: 'dshr-segbar' },
            h('span', { className: 'dshr-brand-sub' }, t('segment.label')),
            h('button', {
              type: 'button', className: 'dshr-ctl', disabled: detailSegmentIndex <= 0,
              onClick: () => { setPlaying(false); setSegmentIndex(Math.max(0, detailSegmentIndex - 1)) },
              'aria-label': t('segment.prev'),
            }, '‹'),
            h('div', { className: 'dshr-seglist' },
              detailSegments.map((segment, index) => h('button', {
                key: segment.start,
                type: 'button',
                className: 'dshr-chip',
                'data-active': index === detailSegmentIndex ? 'true' : 'false',
                onClick: () => { setPlaying(false); setSegmentIndex(index) },
              }, `${focus.start + segment.start + 1}–${focus.start + segment.start + segment.rounds.length}`)),
            ),
            h('button', {
              type: 'button', className: 'dshr-ctl', disabled: detailSegmentIndex >= detailSegments.length - 1,
              onClick: () => { setPlaying(false); setSegmentIndex(Math.min(detailSegments.length - 1, detailSegmentIndex + 1)) },
              'aria-label': t('segment.next'),
            }, '›'),
          )
          : null,
        h('div', {
          ref: stageRef,
          className: 'dshr-stage',
          'data-continue': focus && !detailed ? 'true' : 'false',
          'data-dragging': dragging ? 'true' : 'false',
          onPointerDown,
          onPointerMove,
          onPointerUp: endDrag,
          onPointerCancel: endDrag,
          onDoubleClick: () => { if (!detailed) fitAll() },
        },
        layout && !detailed
          ? h('div', {
            className: 'dshr-world',
            style: { transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`, width: layout.width, height: layout.height },
          },
          h(EdgeLayer, { layout: layout, t }),
          focus ? detailLayout.cards.map(renderDetailCard) : overviewLayout.cards.map(renderOverviewCard),
          focus ? continueButtons : null,
          )
          : null,
        !detailed && activeTurn && layout && layout.cards.length === 0
          ? h('div', { className: 'dshr-empty-note' }, t('empty.turn'))
          : null,

        toast ? h('div', { className: 'dshr-toast', key: toast.id, role: 'status' }, toast.text) : null,
        detailed ? h(DetailedList, { t, nodes: detailNodes, selectedSeq, onSelect: node => setSelectedSeq(node.seq) }) : null,
        focus && !detailed && detailLayout
          ? h(MiniMap, {
            t, layout: layout, viewport, stage: stageSize,
            onJump: (worldX, worldY) => {
              const stage = stageRef.current
              if (!stage) return
              setViewport(current => ({
                scale: current.scale,
                x: stage.clientWidth / 2 - worldX * current.scale,
                y: stage.clientHeight / 2 - worldY * current.scale,
              }))
            },
          })
          : null,
        focus && !detailed && detailLayout && keypoints.length > 1
          ? h('div', { className: 'dshr-keynav', role: 'group', 'aria-label': t('nav.start') },
            h('button', { type: 'button', className: 'dshr-ctl', onClick: () => jumpKey(0) }, t('nav.start')),
            h('button', { type: 'button', className: 'dshr-ctl', onClick: () => jumpKey(safeKeyIndex - 1), 'aria-label': t('nav.prev') }, '‹'),
            h('span', { className: 'dshr-keynav-pos' }, t('nav.position').replace('{k}', String(safeKeyIndex + 1)).replace('{n}', String(keypoints.length))),
            h('button', { type: 'button', className: 'dshr-ctl', onClick: () => jumpKey(safeKeyIndex + 1), 'aria-label': t('nav.next') }, '›'),
            h('button', { type: 'button', className: 'dshr-ctl', onClick: () => jumpKey(keypoints.length - 1) }, t('nav.final')),
          )
          : null,
        !detailed
          ? h('div', { className: 'dshr-legend' },
            h('span', { className: 'dshr-badge' }, t('brand.simplified')),
            h('span', null, t('panel.hidden')),
          )
          : null,
        continueTarget && !detailed
          ? h(Phase1RunPanel, {
            t, request: requestRun, target: continueTarget,
            onClose: () => setContinueTarget(null),
          })
          : null,
        filesOpen && !detailed
          ? h(FileChangesPanel, {
            t, data: turnFileList,
            panelView: { pos: filesPos, dragging: filesDragging, onDragStart: startFilesDrag },
            onClose: () => setFilesOpen(false),
            onJump: entry => {
              const phase = phases.find(candidate => candidate.index === entry.phases[0])
              setFilesOpen(false)
              if (phase) drillPhase(phase)
            },
          })
          : null,
        detailed
          ? h(RawPanel, {
            t, node: rawNode,
            onClose: () => { setSelectedSeq(null); setPanelPos(null) },
            panelView: { pos: panelPos, dragging: panelDragging, onDragStart: startPanelDrag },
          })
          : h(DetailPanel, {
            t,
            target: selectedRect && selectedRect.type === 'phase'
              ? { ...selectedRect, aiTitle: aiTitleList ? aiTitleList[selectedRect.phase.start] : undefined }
              : selectedRect,
            onClose: () => { setSelectedKey(null); setPanelPos(null) },
            panelView: { pos: panelPos, dragging: panelDragging, onDragStart: startPanelDrag },
          }),
        ),
      )
    }

    /* ------------------------------------------------------------------ plugin */

    const TITLE_COMMAND = 'replay-titles'
    const RUN_COMMAND = 'replay-run'

    return {
      inject: ['slots', 'locale', 'remote', 'remote.commands'],
      /** Test-only surface: the pan-ignore rule that protects in-stage controls. */
      __testing: { PAN_IGNORE_SELECTOR, shouldIgnorePan },
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICT), 'dsh-replay:locale')
        const t = ctx.locale.bind(NS)
        const remote = typeof ctx.get === 'function' ? ctx.get('remote') : ctx.remote

        /**
         * Ask the Host command bridge to label the phases with the session model.
         * The command returns its titles through CommandResult.text.
         */
        const requestTitles = async (sessionId, payload) => {
          const commands = remote && remote.commands
          if (!commands || typeof commands.execute !== 'function') throw new Error(t('ai.unavailable'))
          const line = `/${TITLE_COMMAND} ${JSON.stringify(payload)}`
          let execution
          try {
            execution = await commands.execute(sessionId, line, [])
          } catch (error) {
            throw new Error(error && error.message ? error.message : String(error))
          }
          // Remote results arrive wrapped as { ok, value }; the command execution
          // (commandId + CommandResult) sits in `value`.
          const settled = execution && execution.value !== undefined ? execution.value : execution
          const result = settled && settled.result
          if (!result) throw new Error(t('ai.failed'))
          if (result.kind !== 'success') throw new Error(result.text || t('ai.failed'))
          let parsed
          try {
            parsed = JSON.parse(result.text)
          } catch {
            throw new Error(t('ai.failed'))
          }
          if (!parsed || !Array.isArray(parsed.titles)) throw new Error(t('ai.failed'))
          return parsed.titles
        }

        /**
         * Phase 1 run actions: create / status / diff / adopt / revert / drift /
         * cancel. The Host returns a JSON payload in CommandResult.text.
         */
        const requestRun = async (sessionId, payload) => {
          const commands = remote && remote.commands
          if (!commands || typeof commands.execute !== 'function') throw new Error(t('run.noCommand'))
          const line = `/${RUN_COMMAND} ${JSON.stringify(payload)}`
          let execution
          try {
            execution = await commands.execute(sessionId, line, [])
          } catch (error) {
            throw new Error(error && error.message ? error.message : String(error))
          }
          const settled = execution && execution.value !== undefined ? execution.value : execution
          const result = settled && settled.result
          if (!result) throw new Error(t('run.noCommand'))
          if (result.kind !== 'success') throw new Error(result.text || t('run.error'))
          let parsed
          try {
            parsed = JSON.parse(result.text)
          } catch {
            throw new Error(t('run.error'))
          }
          if (!parsed || parsed.ok !== true) throw new Error(parsed && parsed.error ? parsed.error : t('run.error'))
          return parsed
        }

        ctx.slots.inject('conversation.view', () => ctx.slots.register({
          name: 'conversation.view',
          id: 'replay',
          order: 20,
          locale: NS,
          label: () => t('view.label'),
          inject: sessionId => ({ t, aiTitles: payload => requestTitles(sessionId, payload), runCommand: payload => requestRun(sessionId, payload) }),
        }, ReplayView))
      },
    }
  },
})
