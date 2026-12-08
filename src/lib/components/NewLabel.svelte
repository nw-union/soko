<!-- New のラベル。動画時間のラベル（DurationLabel.svelte）と同じ丸い形で、全体を黄色くする。記号は付けず文字だけ -->
<span class="new">New</span>

<style>
  .new {
    flex: none;
    display: inline-flex;
    align-items: center;
    padding: 0.2rem 0.55rem;
    border-radius: 999px;
    /* 元の黄色の地に白い文字（コントラストは低め） */
    background: #ffd60a;
    color: #fff;
    font: 600 0.7rem/1.2 system-ui, sans-serif;
  }
</style>
