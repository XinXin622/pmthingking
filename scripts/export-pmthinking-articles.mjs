import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const SITE_URL = "https://read.pmthinking.com/";
const OUTPUT_MD_FILE = "pmthinking-articles.md";
const OUTPUT_GROUPED_MD_FILE = "pmthinking-articles-by-topic.md";
const OUTPUT_CATEGORY_MD_FILE = "pmthinking-articles-by-category.md";
const RSC_SCRIPT_PREFIX = 'self.__next_f.push([1,"';

/**
 * Extract all Next.js RSC payload chunks embedded in the HTML response.
 *
 * @param {string} source
 * @returns {string[]}
 */
function extractRscChunks(source) {
  const chunks = [];
  let searchStart = 0;

  while (searchStart < source.length) {
    const chunkStart = source.indexOf(RSC_SCRIPT_PREFIX, searchStart);

    if (chunkStart === -1) {
      break;
    }

    const contentStart = chunkStart + RSC_SCRIPT_PREFIX.length;
    const chunkEnd = source.indexOf('"])</script>', contentStart);

    if (chunkEnd === -1) {
      break;
    }

    chunks.push(source.slice(contentStart, chunkEnd));
    searchStart = chunkEnd + 1;
  }

  return chunks;
}

/**
 * Decode a raw RSC string chunk into plain text.
 *
 * @param {string} chunk
 * @returns {string}
 */
function decodeRscChunk(chunk) {
  return JSON.parse(`"${chunk}"`);
}

/**
 * Find and parse the embedded article array from decoded RSC chunks.
 *
 * @param {string[]} chunks
 * @returns {Array<Record<string, unknown>>}
 */
function extractArticles(chunks) {
  for (const rawChunk of chunks) {
    const decodedChunk = decodeRscChunk(rawChunk);
    const arrayStart = decodedChunk.indexOf('[{"id":');
    const arrayEnd = decodedChunk.indexOf('],"initialId":');

    if (arrayStart === -1 || arrayEnd === -1 || arrayEnd <= arrayStart) {
      continue;
    }

    const articleListJson = `${decodedChunk.slice(arrayStart, arrayEnd)}]`;

    return JSON.parse(articleListJson);
  }

  throw new Error("Unable to locate article data in the homepage payload.");
}

/**
 * Normalize article text fields to single-line Markdown-friendly content.
 *
 * @param {unknown} value
 * @returns {string}
 */
function normalizeText(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .replace(/\uFFFD/g, "")
    .trim();
}

/**
 * Remove Japanese kana so the generated Chinese index stays language-consistent.
 *
 * @param {string} value
 * @returns {string}
 */
function stripJapaneseKana(value) {
  return value
    .replace(/[\u3040-\u30ff\u31f0-\u31ff]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Escape Markdown-sensitive characters in link text and descriptions.
 *
 * @param {string} value
 * @returns {string}
 */
function escapeMarkdown(value) {
  return value.replace(/([\\[\]])/g, "\\$1");
}

/**
 * Build a sanitized display text for user-facing Markdown.
 *
 * @param {string} value
 * @param {string} fallback
 * @returns {string}
 */
function buildDisplayText(value, fallback) {
  return stripJapaneseKana(normalizeText(value)) || fallback;
}

/**
 * Select a high-level Chinese category for each article.
 *
 * @param {{ title: string, lead: string, source: string, topic: string }} article
 * @returns {string}
 */
function categorizeArticle(article) {
  const haystack = [
    article.title,
    article.lead,
    article.topic,
    article.source,
  ]
    .filter(Boolean)
    .join(" | ")
    .toLowerCase();

  const categoryRules = [
    {
      name: "AI与技术",
      keywords: [
        "ai",
        "gpt",
        "chatgpt",
        "llm",
        "人工智能",
        "神经网络",
        "机器学习",
        "浏览器",
        "数据库",
        "软件",
        "计算机",
        "编程",
        "代码",
        "工程",
        "互联网",
        "seo",
        "web",
        "chrome",
        "iphone",
      ],
    },
    {
      name: "产品与设计",
      keywords: [
        "产品",
        "pm",
        "用户",
        "交互",
        "体验",
        "设计",
        "ui",
        "ux",
        "界面",
        "notion",
        "figma",
        "arc",
        "retool",
        "linear",
      ],
    },
    {
      name: "创业与商业",
      keywords: [
        "创业",
        "公司",
        "商业",
        "市场",
        "增长",
        "平台",
        "经济",
        "投资",
        "收购",
        "供应",
        "竞争",
        "战略",
        "盈利",
        "成本",
        "创作者经济",
      ],
    },
    {
      name: "组织与管理",
      keywords: [
        "团队",
        "组织",
        "管理",
        "领导",
        "文化",
        "协作",
        "招聘",
        "责任",
        "执行",
        "决策",
        "沟通",
        "dri",
      ],
    },
    {
      name: "知识管理与工具",
      keywords: [
        "知识",
        "笔记",
        "memex",
        "tools for thought",
        "卡片",
        "文档",
        "写作",
        "阅读",
        "信息",
        "学习地图",
        "知识图谱",
        "second brain",
      ],
    },
    {
      name: "学习与思维",
      keywords: [
        "思维",
        "模型",
        "第一性",
        "学习",
        "教育",
        "阅读方法",
        "问题",
        "原则",
        "框架",
        "创造",
        "洞见",
        "概念",
      ],
    },
    {
      name: "职业与工作方法",
      keywords: [
        "工作",
        "职业",
        "效率",
        "时间管理",
        "习惯",
        "职场",
        "程序员",
        "设计师",
        "工作空间",
        "优先级",
        "生产力",
      ],
    },
    {
      name: "个人成长与生活",
      keywords: [
        "生活",
        "成长",
        "人生",
        "痛苦",
        "快乐",
        "休息",
        "睡眠",
        "魅力",
        "关系",
        "诚实",
        "有限性",
        "自我",
      ],
    },
    {
      name: "历史与社会观察",
      keywords: [
        "历史",
        "中国",
        "美国",
        "经济改革",
        "社会",
        "文明",
        "社区",
        "李光耀",
        "邓小平",
        "近现代",
      ],
    },
    {
      name: "人物与案例",
      keywords: [
        "jobs",
        "apple",
        "microsoft",
        "google",
        "amazon",
        "shopify",
        "stripe",
        "duolingo",
        "canva",
        "midjourney",
        "patrick collison",
        "paul buchheit",
        "nat friedman",
        "engelbart",
        "ivan zhao",
      ],
    },
  ];

  for (const rule of categoryRules) {
    if (rule.keywords.some((keyword) => haystack.includes(keyword))) {
      return rule.name;
    }
  }

  return "其他";
}

async function main() {
  const response = await fetch(SITE_URL, {
    headers: {
      "user-agent": "Mozilla/5.0",
    },
  });

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status} ${response.statusText}`);
  }

  const html = await response.text();
  const rawArticles = extractArticles(extractRscChunks(html));

  const deduplicated = new Map();

  for (const article of rawArticles) {
    const id = Number(article.id);
    const title = normalizeText(article.title);

    if (!Number.isFinite(id) || !title) {
      continue;
    }

    deduplicated.set(id, {
      id,
      title,
      url: `https://read.pmthinking.com/p/${id}`,
      lead: normalizeText(article.lead),
      source: normalizeText(article.source),
      topic: normalizeText(article.topic),
    });
  }

  const articles = Array.from(deduplicated.values()).sort((left, right) => left.id - right.id);
  const generatedAt = new Date().toISOString();

  const flatMdLines = [
    "# 产品沉思录文章清单",
    "",
    `- 来源：${SITE_URL}`,
    `- 生成时间：${generatedAt}`,
    `- 文章总数：${articles.length}`,
    "- 排序方式：按文章 id 升序",
    "",
  ];

  for (const [index, article] of articles.entries()) {
    const description = article.lead || article.topic || "No summary available.";
    flatMdLines.push(
      `${index + 1}. [${escapeMarkdown(article.title)}](${article.url}) - ${escapeMarkdown(description)}`
    );
  }

  const groupedArticles = new Map();

  for (const article of articles) {
    const topic = article.topic || "未分类";

    if (!groupedArticles.has(topic)) {
      groupedArticles.set(topic, []);
    }

    groupedArticles.get(topic).push(article);
  }

  const groupedMdLines = [
    "# 产品沉思录文章主题索引",
    "",
    `- 来源：${SITE_URL}`,
    `- 生成时间：${generatedAt}`,
    `- 文章总数：${articles.length}`,
    `- 主题总数：${groupedArticles.size}`,
    "",
    "## 主题列表",
    "",
  ];

  const sortedTopics = Array.from(groupedArticles.entries()).sort((left, right) => {
    if (right[1].length !== left[1].length) {
      return right[1].length - left[1].length;
    }

    return left[0].localeCompare(right[0], "zh-Hans-CN");
  });

  for (const [topic, topicArticles] of sortedTopics) {
    groupedMdLines.push(`- ${escapeMarkdown(topic)} (${topicArticles.length})`);
  }

  groupedMdLines.push("");

  for (const [topic, topicArticles] of sortedTopics) {
    groupedMdLines.push(`## ${escapeMarkdown(topic)} (${topicArticles.length})`);
    groupedMdLines.push("");

    for (const article of topicArticles) {
      const description = article.lead || "No summary available.";
      groupedMdLines.push(
        `- [${escapeMarkdown(article.title)}](${article.url}) - ${escapeMarkdown(description)}`
      );
    }

    groupedMdLines.push("");
  }

  const categoryGroups = new Map();

  for (const article of articles) {
    const category = categorizeArticle(article);

    if (!categoryGroups.has(category)) {
      categoryGroups.set(category, []);
    }

    categoryGroups.get(category).push(article);
  }

  const sortedCategories = Array.from(categoryGroups.entries()).sort((left, right) => {
    if (right[1].length !== left[1].length) {
      return right[1].length - left[1].length;
    }

    return left[0].localeCompare(right[0], "zh-Hans-CN");
  });

  const categoryMdLines = [
    "# 产品沉思录文章中文分类索引",
    "",
    `- 来源：${SITE_URL}`,
    `- 生成时间：${generatedAt}`,
    `- 文章总数：${articles.length}`,
    `- 分类总数：${sortedCategories.length}`,
    "- 说明：这里使用中文人工大类整理，并移除了生成文本中的日文假名。",
    "",
    "## 分类列表",
    "",
  ];

  for (const [category, categoryArticles] of sortedCategories) {
    categoryMdLines.push(`- ${category} (${categoryArticles.length})`);
  }

  categoryMdLines.push("");

  for (const [category, categoryArticles] of sortedCategories) {
    categoryMdLines.push(`## ${category} (${categoryArticles.length})`);
    categoryMdLines.push("");

    for (const article of categoryArticles) {
      const displayTitle = buildDisplayText(article.title, `Article ${article.id}`);
      const description = buildDisplayText(article.lead, "No summary available.");

      categoryMdLines.push(
        `- [${escapeMarkdown(displayTitle)}](${article.url}) - ${escapeMarkdown(description)}`
      );
    }

    categoryMdLines.push("");
  }

  const outputMdPath = path.resolve(process.cwd(), OUTPUT_MD_FILE);
  const outputGroupedMdPath = path.resolve(process.cwd(), OUTPUT_GROUPED_MD_FILE);
  const outputCategoryMdPath = path.resolve(process.cwd(), OUTPUT_CATEGORY_MD_FILE);

  await mkdir(path.dirname(outputMdPath), { recursive: true });
  await writeFile(outputMdPath, `${flatMdLines.join("\n")}\n`, "utf8");
  await writeFile(outputGroupedMdPath, `${groupedMdLines.join("\n")}\n`, "utf8");
  await writeFile(outputCategoryMdPath, `${categoryMdLines.join("\n")}\n`, "utf8");

  console.log(`Exported ${articles.length} articles to ${outputMdPath}`);
  console.log(`Exported ${groupedArticles.size} topics to ${outputGroupedMdPath}`);
  console.log(`Exported ${sortedCategories.length} categories to ${outputCategoryMdPath}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
