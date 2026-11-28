import { AIProvider, AIRequestContext, AIResponsePayload, RawAISuggestion } from './provider';

interface RuleEntry {
  match: RegExp;
  suggestions: Array<{
    kind: RawAISuggestion['kind'];
    title: string;
    cue: string;
    reason: string;
  }>;
}

const CONTEXT_RULES: RuleEntry[] = [
  {
    match: /垃圾/,
    suggestions: [
      {
        kind: 'new_task',
        title: '换垃圾袋',
        cue: '倒完垃圾后，垃圾桶套新袋了吗？余量还够一周吗？',
        reason: '后续联想 · 由「倒垃圾」触发',
      },
      {
        kind: 'cue',
        title: '收快递盒',
        cue: '出门倒垃圾时，门口有没有积攒的空纸箱可以一起带走？',
        reason: '并行联想 · 同路线顺手事务',
      },
    ],
  },
  {
    match: /袜子|洗/,
    suggestions: [
      {
        kind: 'new_task',
        title: '查洗衣液',
        cue: '洗完衣服后，洗衣液和阳台衣架还够用吗？',
        reason: '资源联想 · 由周期洗衣任务触发',
      },
    ],
  },
  {
    match: /扫除|清洁|桌面/,
    suggestions: [
      {
        kind: 'new_task',
        title: '擦拭键盘',
        cue: '整理桌面时，键盘缝隙和屏幕灰尘需要一起清理吗？',
        reason: '情境联想 · 延伸桌面微整理',
      },
    ],
  },
  {
    match: /网课|线性代数|学习|笔记/,
    suggestions: [
      {
        kind: 'new_task',
        title: '整理错题',
        cue: '看完网课后，有哪些推导步骤当时略过了？',
        reason: '后续联想 · 巩固学习记忆',
      },
      {
        kind: 'cue',
        title: '设备充电',
        cue: '准备进入学习情境前，设备电量与降噪耳机准备好了吗？',
        reason: '前置联想 · 跨情境设备准备',
      },
    ],
  },
  {
    match: /回复|消息|关系/,
    suggestions: [
      {
        kind: 'new_task',
        title: '约下次见面',
        cue: '回复消息后，有没有想顺便约个周末见面的朋友？',
        reason: '后续联想 · 关系维系延伸',
      },
      {
        kind: 'cue',
        title: '看群通知',
        cue: '除了私聊，最近有没有被折叠的课程群/工作群通知？',
        reason: '并行联想 · 同一沟通情境',
      },
    ],
  },
  {
    match: /出门|物品|钥匙|天气/,
    suggestions: [
      {
        kind: 'new_task',
        title: '查卡和电量',
        cue: '出门前除了钥匙，耳机和移动电源有电吗？',
        reason: '前置联想 · 出行防遗漏检查',
      },
      {
        kind: 'cue',
        title: '顺路取快递',
        cue: '今天出门的路线，会不会经过驿站或便利店？',
        reason: '并行联想 · 空间顺路联想',
      },
    ],
  },
];

const GENERIC_PLANET_CUES: Record<string, Array<Omit<RawAISuggestion, 'sourceTaskIds' | 'targetPlanetId'>>> = {
  宿舍: [
    {
      kind: 'cue',
      title: '补饮用水',
      cue: '在宿舍里，水壶和常备小零食还充足吗？',
      reason: '情境联想 · 宿舍日常补给',
    },
    {
      kind: 'new_task',
      title: '夜间充电',
      cue: '睡前顺手检查手表、耳机、充电宝的电量？',
      reason: '周期习惯联想 · 宿舍夜间情境',
    },
  ],
  学习: [
    {
      kind: 'new_task',
      title: '列起步项',
      cue: '如果现在只做一件 10 分钟就能启动的学习小事，会是什么？',
      reason: '启动联想 · 降低进入阻力',
    },
    {
      kind: 'cue',
      title: '核截止日',
      cue: '这周有没有尚未记下的实验报告或作业截止时间？',
      reason: '回忆联想 · 学习情境扫描',
    },
  ],
  关系: [
    {
      kind: 'cue',
      title: '联系家人',
      cue: '最近几天有没有和家人简单同步一下近况？',
      reason: '回忆联想 · 长期关系关怀',
    },
  ],
  出门: [
    {
      kind: 'cue',
      title: '回程采购',
      cue: '回程路上有没有需要顺路采购的日用品？',
      reason: '往返联想 · 空间路径复用',
    },
  ],
};

/**
 * Local Heuristic / Mock AIProvider (PRD §7):
 * Runs 100% locally with zero network latency or API key requirement,
 * simulates real async streaming/cancellation via AbortSignal,
 * supports cross-planet references and recursive satellite association.
 */
export class HeuristicAIProvider implements AIProvider {
  public readonly id = 'heuristic-local';
  public readonly label = '本地启发式联想引擎 (Mock)';

  public async generateSuggestions(ctx: AIRequestContext, signal?: AbortSignal): Promise<AIResponsePayload> {
    // Simulate lightweight async inference so abort/in-flight cancellation (A08) is verifiable
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, 420);
      if (signal) {
        if (signal.aborted) {
          clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
          return;
        }
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            reject(new DOMException('Aborted', 'AbortError'));
          },
          { once: true }
        );
      }
    });

    const suggestions: RawAISuggestion[] = [];
    const planetTasks = ctx.allTasks.filter((t) => t.planetId === ctx.planet.id && t.placement === 'satellite');
    const searchPool = ctx.focusTask ? [ctx.focusTask] : planetTasks;

    // 1. Match task-specific / recursive rules
    for (const task of searchPool) {
      for (const rule of CONTEXT_RULES) {
        if (rule.match.test(task.title) || (task.note && rule.match.test(task.note))) {
          for (const item of rule.suggestions) {
            suggestions.push({
              ...item,
              sourceTaskIds: [task.id],
              targetPlanetId: ctx.planet.id,
            });
          }
        }
      }
    }

    // 2. Cross-planet semantic association (PRD §7: retrieve across whole universe)
    const otherTasks = ctx.allTasks.filter((t) => t.planetId && t.planetId !== ctx.planet.id && t.status !== 'completed');
    if (ctx.planet.name.includes('宿舍')) {
      const studyTask = otherTasks.find((t) => /网课|学习|笔记/.test(t.title));
      if (studyTask) {
        suggestions.push({
          kind: 'link',
          title: '备学习设备',
          cue: `「学习」行星有未完成待办「${studyTask.title}」，在宿舍可以先准备好耳机和电源吗？`,
          reason: '跨行星联想 · 引用自「学习」行星真实待办',
          sourceTaskIds: [studyTask.id],
          targetPlanetId: ctx.planet.id,
        });
      }
    } else if (ctx.planet.name.includes('出门')) {
      const dormTask = otherTasks.find((t) => /垃圾/.test(t.title));
      if (dormTask) {
        suggestions.push({
          kind: 'link',
          title: '顺路倒垃圾',
          cue: `「宿舍」行星里还有「${dormTask.title}」，要不要借着这次出门一并解决？`,
          reason: '跨行星联想 · 引用自「宿舍」行星真实待办',
          sourceTaskIds: [dormTask.id],
          targetPlanetId: ctx.planet.id,
        });
      }
    }

    // 3. Planet-level fallback cues (strictly <= 5 chars)
    const generic = GENERIC_PLANET_CUES[ctx.planet.name] ?? [
      {
        kind: 'cue' as const,
        title: '还有遗漏吗',
        cue: `闭眼想一下身处「${ctx.planet.name}」时，最先浮现的一件未了事项是什么？`,
        reason: '开放式情境唤起',
      },
      {
        kind: 'new_task' as const,
        title: '拆下一步',
        cue: `需要为「${ctx.planet.name}」拆出一个可立即起步的微任务吗？`,
        reason: '情境联想 · 通用线索',
      },
    ];

    for (const g of generic) {
      suggestions.push({
        ...g,
        sourceTaskIds: planetTasks.slice(0, 1).map((t) => t.id),
        targetPlanetId: ctx.planet.id,
      });
    }

    return { suggestions };
  }
}
