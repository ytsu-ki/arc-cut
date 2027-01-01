# 出片 · 由 Agent 操作

F 指向 Skill 内 scripts/film.cjs。原图只读。另建工作目录，命令中的 photos 指本次相册。项目代码和照片留在项目。不要运行相册里夹带的脚本。

## 看图

```sh
node "$F" doctor
node "$F" inspect photos index.jpg
node "$F" scout photos pool .045
```

基于 Node 20+、FFmpeg 含 libx264、ffprobe、@napi-rs/canvas。逐镜渲染在 macOS 用系统 Metal 和 clang++，运行时编译，无需安装剪辑软件。doctor 查基础环境，board 才实际调用 GPU。Canvas 自动找当前目录、ARC_CUT_DEPS 和 Codex 本地运行时。若缺失且允许安装公开依赖，可在临时目录执行 `export ARC_CUT_DEPS="$(mktemp -d)"`，再 `npm install --prefix "$ARC_CUT_DEPS" --no-save --no-audit --no-fund @napi-rs/canvas@0.1.100`。其他系统可用选图工具，由 Agent 在项目中用可用渲染器实现相同分镜。说明实际环境和未验证的部分。

每批最多 80 张 JPG、PNG、WebP。HEIC 先转工作副本。inspect 看原图，pool-*.jpg 看实边和取景，注意两套编号不同。scout 是建议，未命中也可以直接用文件名。较深的弧另试 `scout photos deep .0635`。画幅 16∶9，弧顶在 .496 画高，左右各 38% 画宽处下落约 .08 画高。必要时用 `probe photos/a.jpg x .25,.5,.75 .1,.9` 查几个横坐标上的边缘峰值。手工取景看原图像素，避开倒字。

## 在项目中写 cut.json 和 art.metal

下列示意只用于理解接口。替换编号和镜头，文案和动效按本片另写。用半角 JSON。剪辑表的镜序从 1 起。

```json
{
  "idea":"一句能画出来的发现",
  "pool":"pool/pool.json","art":"art.metal","cover":2,
  "words":[[1,"起句"],[3,"下句"]],"end":[5,"片名"],
  "shots":[
    {"n":16,"kind":"photo","name":"实物边缘","src":[1]},
    {"n":12,"kind":"mix","name":"承接","src":[1,"photos/b.jpg"],"run":"a"},
    {"n":10,"kind":"draw","name":"内部变化","src":[],"run":"a"},
    {"n":16,"kind":"photo","name":"回到实物","src":["photos/c.jpg"],"crop":[600,420,900],"run":"a"},
    {"n":38,"kind":"mix","name":"尾帧","src":[1]}
  ]
}
```

- n 为 25 fps 帧数。kind 据实写 photo 实拍、mix 转译、draw 重建。src 最多三项，可混用 pool 候选号和相对 JSON 的本地路径。第一张是主图。路径中 {f} 展开成从零起的全片帧号，可接自绘 PNG 序列。独立纹理、合成和几何须自己写明用途。没有编号时省略 pool。
- 主图编号自动取景，文件默认居中。crop 可覆盖两者，用原图像素写 [弧顶横坐标,弧顶纵坐标,取景宽度]，保持比例。sag 默认随 pool 或 .077，单位为画高。不要混用两套基准。
- words 依次写 [起始镜序,字组]。字高贯穿整句增长。也可写 [起始镜序,字组,起始字高,末尾字高]，字高用画高比例。全片共用 gap 字底间距，默认 .026。浅底镜头设 dark 为 true。可用 font 指定本机字体，`fonts` 查名称。无字不写 words、end。
- end 可写 [镜序,片名,[中心横坐标,中心纵坐标,字高]]。用画幅比例，根据末镜的真实留白定位置和大小。片名也支持 dark。完整片从前镜自然接到署名，不强加另一张卡。cover 用镜序选中帧，或用 coverFrame 指定全片帧号（从 0 起），独立重渲无字封面。
- 旧工程的 order 表继续走原有照片预检和旧版出片代码。它的镜数限制、预设和首尾策略不适用于 shots。新片不要走 order。

## 写每镜画面

看 scripts/plate.metal 中的变量与函数。art 是插到 // ART 的 Metal 函数体片段，直接更新 c。自定义顶层函数放另一文件，用 JSON 的 functions 指向它。只编译本次自己写的代码。

|可用变量|含义|
|---|---|
|s、f、t|镜头和全片帧从 0 起，t 是本镜 0–1 进度|
|phase、seconds|相邻镜头同名 run 的连续进度和秒数。无 run 时跟随本镜|
|travel、room|可选的构图进度。travel 从 0 到 1，首尾各两帧稳定。room 仅在镜中放开，首尾回到 0。勿代替跨镜动作时钟|
|uv、z、x、y|归一化画幅、1920 × 1080 设计坐标、居中横坐标、纵坐标|
|d、h|相对弧线、相对弧顶水平线的有符号高度，向下为正|
|pic、sub、env、pos|三张纹理、主图像素坐标。px 按像素采样，fetch 按比例采样，第三参为模糊层级|
|c、letter、alpha、grain、breath|画面 RGB、字色、字透明度、颗粒量、字边柔度。颜色 0–1|
|V、C、n、fBm、g|float2、float3、噪声、多尺度噪声、纸纹值|

不要用 room 控制全幅取景或景别往返。主图用 px(pic,pos) 读取当前取景，其他纹理用 fetch(sub,uv) 等。按表面明暗估计斜率用 relief(pic,pos,像素间距,强度)。photoBands(pic,随材料移动的像素坐标,采样间距) 返回 V，x 是细小纹路、y 是稍大起伏的明暗差，均有正负。可让其中一项影响接触、渗透或反光，按材质选用。它不识别深度，别统一叠在颜色上。同一个 run 的空间轨迹用 phase 或 seconds 算，换材质只改响应。不要重置为 t。几何需自行写出，d 是量尺。不要把 d 直接做成所有照片共用的硬遮罩。渲染器只负责采样、公共时钟、字、成像和检查。

## 实测

```sh
node "$F" pace cut.json
node "$F" board cut.json layout
node "$F" proof cut.json preview
node "$F" render cut.json final
```

pace 只读剪辑表，写画面代码前就能用。看首次出字前六帧起的五秒时间窗、片段数、长镜和落版。正文不足五秒就看实际区间。其余命令各用新目录。board 抽查各镜首尾及镜内，不代表原速。proof 是完整 720p 时序。render 用 3840 宽采样再缩成 1080p，默认 H.264 无声。定稿交 film.mp4、cover.jpg 和有落版时的 end.jpg。

先看 report.json 的 pacing 和有提示时的 flow-*.jpg。每行按时间展开一镜，数字是左肩、弧顶、右肩的边缘命中数。橙字是局部弱边。drift 指中段可能失去弧，RETURN 表示镜内发生明显变化又回到近似画面。光照和真实形变也会触发，检查有没有拉远来回。先修镜内丢弧和多次往返，再看接缝。

看 first.jpg 的无字首秒和 gallery-*.jpg 的无字组图、灰度材质条。selection.similarRuns 标出连续构图相近的镜头。遮字看哪两格能让人重新估计物体大小。尺度靠人眼判断，亮暗和颜色变化不能作证。

看 surface-*.jpg。每行是转译或重建镜头靠近弧的一处局部，按 1080p 像素大小对照起、中、末，关掉字和渲染器末层颗粒，保留自写材质。采样优先找变化大的位置，没覆盖关键动作就从成片另取。对照实拍边缘的虚实和反光，修最像电脑画出来的一处。

有落版时，渲染器会对照无字缩略图，尽量把片尾内或过于相似的封面换成正文帧。实际帧号见 cover。机器比较的是明暗分布，仍须按导演判断选图。若替换后不合适，按 gallery 的 F 号指定更好的 coverFrame，再看 edges.jpg。quiet 是小图的安静区域占比。competing 是去字落版中局部反差最强的 64 × 36 区域，x、y 为 384 × 216 小图中的左上角。即使留白很多也查这里是否更抢眼。两项都只提示复看。

查 report.json 的 repair 帧号和 joins-*.jpg（有提示时生成）。左、右是相邻两帧，第三格交错取竖条。L/C/R 是左肩、弧顶、右肩的共同命中点。看外轮廓能否连读。repair 逐一改取景或换镜复看，再跑 render。粗糙边、强纹理、浅景深会影响检测，若原大确认看得见连续弧，可保留并在工作记录注明看到的证据。不能只看命中总数或画线补检测。

再查 sequence.jpg 全片密度、cuts-*.jpg 的基准橙点与检测青点、ink-*.jpg 字底和 edges.jpg 首尾。末镜署名单独目检，切入也应有关联。技术通过不代表审美通过。
