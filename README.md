# 弧剪 · Arc Cut

让照片里不同的东西接住同一条弧。比如玻璃炉口切到石桥，再切到贡多拉划开的水纹。每次换景都保留弧顶和两侧的位置。

这是一个专做 Claude Opus 5.5 发布片风格弧度匹配剪辑的 Skill。Agent 负责选图、裁切、补镜、逐镜编写动画、排字和验片。默认交付 1080p 横版静音短片、无字封面和片尾落版。

## 第一次使用

把这个仓库交给有访问权限、能在本机运行代码的 Agent，发一句话。

> 请安装这个仓库里 skills/arc-cut 的 Skill，检查渲染环境，再用我提供的照片试做五秒。

已经安装后，拖入照片，直接说下面任意一句。

> 用 $arc-cut 把这些照片剪成一支短片，缺的镜头你来补。

> 用 $arc-cut 做一支短片，城市旅游题材是威尼斯。

有几张能看见完整弧顶和两侧的照片就很好。远景、近景、材质细节也可以一起给。无需预裁或挑动效。只有题材时，Agent 会查找公开可用的实拍并记录出处。需要准确呈现指定商品或地点，请提供能辨认主体的原图。

## 安装与验证

固定版 [v24](https://github.com/ytsu-ki/arc-cut/tree/v24/skills/arc-cut) 的安装目录为 [skills/arc-cut](skills/arc-cut)。手动安装时，将这一整个目录放进宿主的技能目录。使用 Codex 时可放到 `~/.agents/skills/arc-cut`。如有同名安装，先核对现有版本。

在仓库根目录运行环境检查。

```sh
node skills/arc-cut/scripts/film.cjs doctor
```

逐镜渲染已在支持 Metal 的 Mac 上实测。需要 Node.js 20+、@napi-rs/canvas、带 libx264 的 FFmpeg、ffprobe 和 macOS 命令行编译工具。基础检查通过后，首次试片会实际调用 GPU。其他平台的完整渲染流程未经同等验证。

- [Skill 入口](skills/arc-cut/SKILL.md)
- [选图与剪辑](skills/arc-cut/references/directing.md)
- [逐镜动画](skills/arc-cut/references/motion.md)
- [渲染与验片](skills/arc-cut/references/render.md)

仓库不含照片、影片、音乐或第三方素材。发布成片前请核对所用素材的许可与署名要求。
