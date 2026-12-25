// Only the surface used by the two reference hands.
declare module '@kobalab/majiang-core' {
  type Hand = { readonly _hand: unique symbol }
  type Parameters = { readonly _parameters: unique symbol }
  const core: {
    Shoupai: { fromString(tiles: string): Hand }
    Util: {
      hule_param(input: {
        zhuangfeng: number
        menfeng: number
        baopai: string[]
        changbang: number
        lizhibang: number
      }): Parameters
      hule(hand: Hand, ron: string, params: Parameters): {
        defen: number
        fenpei?: number[]
        fanshu?: number
        fu?: number
        hupai?: { name: string; fanshu: number | string }[]
      } | undefined
    }
  }
  export default core
}
