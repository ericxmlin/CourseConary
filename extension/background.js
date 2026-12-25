import { createRegistry } from './registry.mjs'

const registry = createRegistry(chrome)
chrome.runtime.onInstalled.addListener(registry.refresh)
chrome.runtime.onStartup.addListener(registry.refresh)
chrome.permissions.onRemoved.addListener(registry.refresh)
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  registry.request(message, sender).then(reply)
  return true
})
