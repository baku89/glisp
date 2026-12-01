// Temporary: a page to try InputCurve on, apart from the app.
import { createPinia } from 'pinia'
import { createApp } from 'vue'

import CurveDemo from './CurveDemo.vue'

createApp(CurveDemo).use(createPinia()).mount('#app')
