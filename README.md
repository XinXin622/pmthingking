# pmthingking

这个仓库整理了 [产品沉思录](https://read.pmthinking.com/) 的文章清单，当前包含：

- `pmthinking-articles.md`：完整文章列表，含标题、链接和一句话摘要。
- `pmthinking-articles-by-topic.md`：按站点原始主题整理的索引。
- `pmthinking-articles-by-category.md`：按中文人工大类整理的索引，不含日文假名。
- `scripts/export-pmthinking-articles.mjs`：用于重新抓取并生成以上文档的脚本。

重新生成文档：

```bash
node .\scripts\export-pmthinking-articles.mjs
```
