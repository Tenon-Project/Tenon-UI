import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderCaptchaChallenge } from './renderer'

describe('captcha renderer', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="captcha"></div>'
    ;(window as any).GenericWidgetCaptcha = undefined
    ;(window as any).GenericExecuteCaptcha = undefined
    ;(window as any).GenericPopupCaptcha = undefined
  })

  it('renders a declared widget captcha and cleans it up', async () => {
    const onToken = vi.fn()
    const cleanup = vi.fn()
    const render = vi.fn((_el, options) => {
      options.done('widget-token')
      return 'widget-id'
    })
    ;(window as any).GenericWidgetCaptcha = { render, cleanup }

    const handle = await renderCaptchaChallenge({
      containerId: 'captcha',
      captcha: {
        site_key: 'site-key',
        client_config: {
          renderer: {
            mode: 'widget',
            global_object: 'GenericWidgetCaptcha',
            render_method: 'render',
            cleanup_method: 'cleanup',
            site_key_option: 'siteKey',
            callback_option: 'done',
            options: { theme: 'auto' },
          },
        },
      },
      onToken,
    })

    expect(render).toHaveBeenCalledWith(
      document.getElementById('captcha'),
      expect.objectContaining({ siteKey: 'site-key', theme: 'auto' }),
    )
    expect(onToken).toHaveBeenCalledWith('widget-token')

    handle?.reset()
    expect(cleanup).toHaveBeenCalledWith('widget-id')
  })

  it('runs a declared execute captcha', async () => {
    const onToken = vi.fn()
    const ready = vi.fn((callback) => callback())
    const execute = vi.fn(() => Promise.resolve('execute-token'))
    ;(window as any).GenericExecuteCaptcha = { ready, execute }

    await renderCaptchaChallenge({
      containerId: 'captcha',
      captcha: {
        name: 'Passive captcha',
        site_key: 'site-key',
        client_config: {
          renderer: {
            mode: 'execute',
            global_object: 'GenericExecuteCaptcha',
            ready_method: 'ready',
            execute_method: 'execute',
            execute_options: { action: 'login' },
          },
        },
      },
      onToken,
    })
    await Promise.resolve()

    expect(ready).toHaveBeenCalled()
    expect(execute).toHaveBeenCalledWith('site-key', { action: 'login' })
    expect(onToken).toHaveBeenCalledWith('execute-token')
  })

  it('maps a declared popup captcha response into payload extras', async () => {
    const onToken = vi.fn()
    const onExtra = vi.fn()
    const show = vi.fn()
    ;(window as any).GenericPopupCaptcha = vi.fn(function (this: any, siteKey, callback) {
      expect(siteKey).toBe('site-key')
      this.show = show
      callback({ ret: 0, ticket: 'popup-ticket', rand: 'popup-rand' })
    })

    await renderCaptchaChallenge({
      containerId: 'captcha',
      captcha: {
        site_key: 'site-key',
        client_config: {
          renderer: {
            mode: 'popup',
            global_object: 'GenericPopupCaptcha',
            success: { field: 'ret', equals: 0 },
            token_field: 'ticket',
            extra_fields: { randstr: 'rand' },
          },
        },
      },
      onToken,
      onExtra,
    })

    expect(show).toHaveBeenCalled()
    expect(onToken).toHaveBeenCalledWith('popup-ticket')
    expect(onExtra).toHaveBeenCalledWith({ randstr: 'popup-rand' })
  })
})
