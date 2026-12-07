<script>
import { initDb } from './common/db'

export default {
  onLaunch() {
    // 启动时先把数据库建好（App 端是 SQLite；H5/小程序端是本地存储兜底）
    initDb().catch((e) => console.error('[db] init failed', e))
  }
}
</script>

<style>
page,
.page {
  background: #fff8fa;
}
</style>
