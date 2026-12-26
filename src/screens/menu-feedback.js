// Observe the final selection after input so pointer, keyboard and pad get the same cues.
export class MenuFeedback {
  entered = -1
  tick = -1

  update({ state, menus, online, audio, time }) {
    const screen = state.screen
    const page = screen === 'lobby' ? 'lobby/' + online.screen : screen
    if (page === 'playing' || (page === 'results' && this.page !== page)) {
      this.page = page
      this.id = page === 'results' ? menus.results?.selected?.id : null
      this.entered = -1
      return
    }
    const menu =
      screen === 'lobby'
        ? online.activeMenu
        : screen === 'setup'
          ? menus.setup.menu
          : screen === 'settings'
            ? menus.settingsScreen.menu
            : screen === 'paused'
              ? menus.pause
              : menus[screen]
    const item = menu?.selected
    const tab = screen === 'setup' ? menus.setup.preset : page === 'lobby/rules' ? online.setup.preset : null // Match setup's preset
    if (this.page && page !== this.page) {
      this.entered = time
      const back =
        screen === 'title' ||
        this.id === 'back' ||
        (screen === 'controls' && ['controller', 'reticle'].includes(this.page)) ||
        (screen === 'settings' && this.page === 'controls') ||
        (page === 'lobby/menu' && this.page.startsWith('lobby/'))
      audio.tone({ type: 'sine', freq: back ? 580 : 490, slide: back ? -240 : 160, gain: 0.065, dur: 0.085 })
      if (!back) audio.tone({ type: 'sine', freq: 830, delay: 0.043, gain: 0.035, dur: 0.085 })
    } else if (this.page && item && time - this.tick > 0.045) {
      const moved = this.id !== item.id
      if (moved || tab !== this.tab || (this.value !== item.value && !['master', 'sfx'].includes(item.id))) {
        audio.tone({ type: 'sine', freq: moved ? 720 : 940, slide: -120, dur: 0.042, gain: 0.045 })
        this.tick = time
      }
    }
    this.page = page
    this.id = item?.id
    this.value = item?.value
    this.tab = tab
  }

  enter({ ctx, time, settings }) {
    const remaining = Math.max(0, 1 - (time - this.entered) / 0.16) ** 3
    ctx.globalAlpha *= 1 - 0.75 * remaining
    if (!settings.data.reducedShake) ctx.translate(-16 * remaining, 0)
  }
}
