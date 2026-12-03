# 記事の配置図(URL・役割・内部リンクの正)

コンテンツマップ(スプレッドシート「メディア Topic cluster」)の全行を、URLと役割に割り当てた表。2026-12-04 作成。
**内部リンクはこの表のURLにだけ張る。** まだ公開されていない記事へのリンクは、ビルド時に自動で普通の文字に戻り、
相手が公開された日の再ビルドでリンクになる(`src/lib/article.ts` の `unlinkUnpublished`)。なので、先に書く記事からも
後で公開する記事へリンクを張ってよい。

URLは `/mountain-climbing/<カテゴリ>/<slug>/`。役割:**ピラー**=そのテーマの総合記事(クラスターの記事へ全部リンク)/
**クラスター**=1つの疑問に答える記事(ピラーへ必ず1本+横の記事へ1〜3本)/**入口**=初心者の最初の1本。
ファネル:**知る**(何が要るか・どう選ぶか)→ **比べる**(おすすめ・ブランド比較)→ **買う**(ブランド・モデルの記事。購入リンクの置き場所)。

## P01 登山靴(boots)

| slug | 主対策KW(準対策KW) | 役割 | ファネル | 張るリンク |
|---|---|---|---|---|
| hiking-boots-guide | 登山靴(登山靴 選び方) | ピラー | 知る | boots の全記事、hiking-socks-guide、hiking-for-beginners |
| hiking-boots-recommend | 登山靴 おすすめ | クラスター | 比べる | hiking-boots-guide、各ブランド記事、womens-hiking-boots、low-cut-hiking-shoes |
| low-cut-hiking-shoes | 登山靴 ローカット(軽登山靴) | クラスター | 比べる | hiking-boots-guide、hiking-boots-recommend、salomon-hiking-shoes |
| hiking-boots-insole | 登山靴 インソール | クラスター | 知る | hiking-boots-guide、hiking-socks-guide |
| hiking-boots-care | 登山靴 洗い方(登山靴 手入れ) | クラスター | 知る | hiking-boots-guide、salomon-hiking-shoes |
| workman-hiking-boots | 登山靴 ワークマン | クラスター | 比べる | hiking-boots-guide、hiking-boots-recommend、workman-rainwear |
| womens-hiking-boots | 登山靴 レディース | クラスター | 比べる | hiking-boots-guide、hiking-boots-recommend、day-hike-packing-list-women |
| salomon-hiking-shoes | サロモン 登山靴 | クラスター | 買う | hiking-boots-guide、hiking-boots-recommend、low-cut-hiking-shoes |
| caravan-hiking-boots | キャラバン 登山靴 | クラスター | 買う | hiking-boots-guide、hiking-boots-recommend |
| montbell-hiking-boots | モンベル 登山靴 | クラスター | 買う | hiking-boots-guide、hiking-boots-recommend |
| sirio-hiking-boots | シリオ 登山靴 | クラスター | 買う | hiking-boots-guide、hiking-boots-recommend(幅広の足) |
| north-face-hiking-boots | ノースフェイス 登山靴 | クラスター | 買う | hiking-boots-guide、hiking-boots-recommend |

## P02 リュック(backpack)

| slug | 主対策KW | 役割 | ファネル | 張るリンク |
|---|---|---|---|---|
| hiking-backpack-guide | 登山リュック(登山リュック おすすめ) | ピラー | 知る・比べる | backpack の全記事、day-hike-packing-list |
| day-hike-backpack | 日帰り登山 リュック | クラスター | 知る | hiking-backpack-guide、day-hike-packing-list |
| womens-hiking-backpack | 登山リュック レディース | クラスター | 比べる | hiking-backpack-guide、womens-hiking-boots |
| hiking-backpack-brands | 登山リュック ブランド | クラスター | 比べる | hiking-backpack-guide、day-hike-backpack |

## P03 レインウェア・P05 ウェア(wear)

| slug | 主対策KW | 役割 | ファネル | 張るリンク |
|---|---|---|---|---|
| hiking-clothes-by-season | 登山 服装 | ピラー | 知る | wear の全記事、hiking-gloves-guide、hiking-socks-guide |
| hiking-wear-guide | 登山ウェア | クラスター | 比べる | hiking-clothes-by-season、hiking-rainwear-guide、mens-hiking-clothes |
| mens-hiking-clothes | 登山 服装 メンズ | クラスター | 比べる | hiking-clothes-by-season、uniqlo-hiking-clothes |
| uniqlo-hiking-clothes | 登山 服装 ユニクロ | クラスター | 比べる | hiking-clothes-by-season、workman-rainwear |
| rokko-early-winter-layering | 登山 レイヤリング | クラスター | 知る | hiking-clothes-by-season、hiking-gloves-guide、rokko-hiking-courses |
| hiking-rainwear-guide | 登山 レインウェア(おすすめ) | ピラー | 知る・比べる | workman-rainwear、hiking-clothes-by-season |
| workman-rainwear | 登山 レインウェア ワークマン | クラスター | 比べる・買う | hiking-rainwear-guide、workman-hiking-boots |

## P04 トレッキングポール・P06 小物(accessories)

| slug | 主対策KW | 役割 | ファネル | 張るリンク |
|---|---|---|---|---|
| trekking-pole-guide | トレッキングポール(長さ) | ピラー | 知る | trekking-pole-recommend、trekking-pole-how-to-use |
| trekking-pole-recommend | トレッキングポール おすすめ | クラスター | 比べる | trekking-pole-guide、trekking-pole-how-to-use |
| trekking-pole-how-to-use | トレッキングポール 使い方 | クラスター | 知る | trekking-pole-guide、trekking-pole-recommend |
| hiking-sunglasses-guide | 登山 サングラス | クラスター | 比べる | beginner-hiking-gear、hiking-headlamp-guide |
| hiking-socks-guide | 登山 靴下 | クラスター | 比べる | hiking-boots-guide、hiking-boots-insole |
| hiking-headlamp-guide | 登山 ヘッドライト | クラスター | 比べる | day-hike-packing-list、maya-night-view |
| hiking-gloves-guide | 登山 手袋 | クラスター | 比べる | hiking-clothes-by-season、rokko-early-winter-layering |
| hiking-stove | 登山 バーナー | クラスター | 比べる | hiking-cookware、hiking-snacks |
| hiking-cookware | 登山 クッカー | クラスター | 比べる | hiking-stove |
| hiking-map | 登山 地図 | クラスター | 知る | day-hike-packing-list、hiking-for-beginners |
| hiking-toilet | 登山 トイレ(携帯トイレ 登山) | クラスター | 知る | day-hike-packing-list-women、day-hike-packing-list |
| hiking-insect-repellent | 登山 虫除け | クラスター | 知る | day-hike-packing-list |
| skittle | スキットル(スキットル 登山) | クラスター | 買う | hiking-stove、cool-hiking-gear |
| cool-hiking-gear | 登山 持ってたらかっこいい | クラスター | 買う | skittle、hiking-cookware、hiking-stove |

## P07 初心者・持ち物・行動食(beginner)

| slug | 主対策KW | 役割 | ファネル | 張るリンク |
|---|---|---|---|---|
| hiking-for-beginners | 登山 初心者 | 入口(ピラー) | 知る | beginner の全記事、各ピラー、関西の入門ルート(rokko/kongo/takao) |
| beginner-hiking-gear | 登山 初心者 装備 | クラスター | 知る・比べる | hiking-for-beginners、hiking-boots-guide、hiking-backpack-guide、hiking-rainwear-guide |
| day-hike-packing-list | 日帰り登山 持ち物 | クラスター | 知る | hiking-for-beginners、day-hike-packing-list-women、hiking-snacks |
| day-hike-packing-list-women | 日帰り登山 持ち物 女子 | クラスター | 知る | day-hike-packing-list、hiking-toilet、womens-hiking-backpack |
| hiking-snacks | 登山 行動食 | クラスター | 知る・買う | day-hike-packing-list、hiking-stove |

## P08 山域別・ルート(route)

| slug | 主対策KW(準対策KW) | 役割 | 張るリンク |
|---|---|---|---|
| rokko-hiking-courses | 六甲山 登山(六甲山 コース) | 関西のハブ | maya-night-view、rokko-early-winter-layering、hiking-for-beginners |
| maya-night-view | 摩耶山 夜景(摩耶山 登山) | クラスター | rokko-hiking-courses、hiking-headlamp-guide |
| kongo-san | 金剛山 登山(金剛山 コース) | クラスター | iwawaki-hiking、hiking-for-beginners |
| iwawaki-hiking | 岩湧山 登山 | クラスター | kongo-san、salomon-hiking-shoes |
| soni-kogen | 曽爾高原(倶留尊山) | クラスター | kuroso-yama |
| kuroso-yama | 倶留尊山 | クラスター | soni-kogen |
| hakkyo-ga-take | 八経ヶ岳 登山 | クラスター | kongo-san、tsurugi-san |
| hachijoiwa | 八丈岩 | クラスター | hiking-for-beginners |
| tsurugi-san | 剣山 登山(剣山 コース) | クラスター | hakkyo-ga-take |
| tsubakuro-dake | 燕岳 登山(燕岳 コース) | クラスター | fuji-beginner |
| takao-beginner-course | 高尾山 登山 初心者(高尾山 初心者コース) | クラスター | takao-inariyama-course、hiking-for-beginners |
| takao-inariyama-course | 高尾山 稲荷山コース | クラスター | takao-beginner-course |
| fuji-beginner | 富士山 登山 初心者 | クラスター | fuji-success-rate、beginner-hiking-gear |
| fuji-success-rate | 富士山 登山 初心者 成功率 | クラスター | fuji-beginner |

## 外部リンクの方針

- 数字・仕様・制度は**一次情報**(メーカー公式、気象庁、国土地理院、環境省、自治体・観光協会、山小屋の公式)へリンクする
- ルートの記事は、自治体・観光協会・交通機関の公式ページ(運行・駐車場・通行止め)へリンクする。情報は変わるので「◯年◯月時点」を添える
- 競合のまとめ記事にはリンクしない。画像を借りたブログは、画像の出典としてだけリンクする
- 外部リンクは `target`/`rel` が自動で付く(`src/lib/article.ts`)
