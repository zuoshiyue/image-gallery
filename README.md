# 星轨画廊 · Image Gallery

个人图片画廊，纯静态，部署在 GitHub Pages：<https://zuoshiyue.github.io/image-gallery/>

- 瀑布流排布（按图片原始宽高排布，不裁切）
- 点击进灯箱，← → 翻页，Esc 关闭，支持触摸滑动
- 网格内方向键移动焦点，Enter 打开大图
- 按分类筛选，分类名 = `photos/` 下的文件夹名
- 深色 / 浅色双主题，记忆在 localStorage

## 放照片

```bash
photos/
├── 旅行/            # 文件夹名即分类名
│   ├── 京都清晨.jpg
│   └── 01-海边.png  # 前缀数字用于排序
├── 美食/
└── 随手拍.jpg       # photos 根目录下的文件归入「未分类」
```

支持 jpg / jpeg / png / webp / gif / bmp / avif。push 之后 CI 会自动扫描 `photos/`、
生成 `data/gallery.json` 并发布，无需手动维护清单。

## 改标题、分类、标签

在 `photos/meta.json` 里按文件名覆盖（键可以是文件名，也可以是相对 `photos/` 的路径）：

```json
{
  "京都清晨.jpg": { "title": "京都的清晨", "category": "旅行", "tags": ["京都"] },
  "01-海边.png": { "title": "海边的下午" }
}
```

不写 `meta.json` 时，标题取文件名（去掉扩展名和开头序号），分类取所在文件夹名。

## 本地预览

```bash
node scripts/build-manifest.mjs   # 生成 data/gallery.json
python3 -m http.server 8080        # 打开 http://localhost:8080
```

## 部署

push 到 main → `.github/workflows/deploy.yml` 构建清单 → 发布到 GitHub Pages。

> `photos/示例/` 是示例图，删掉整个目录即可换成你自己的照片。
