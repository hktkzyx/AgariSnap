declare module '@kobalab/majiang-core' {
  type Hand = { readonly _hand: unique symbol }
  type Parameters = { readonly _parameters: unique symbol }
  const core: {
    Shoupai: { fromString(tiles: string): Hand; valid_mianzi(m: string): string | undefined }
    rule(options: Record<string, unknown>): object
    Util: {
      hule_param(input: {
        zhuangfeng: number; menfeng: number; rule: object
        baopai: string[]; fubaopai: string[]; changbang: number; lizhibang: number
        lizhi: number; yifa: boolean; lingshang: boolean; qianggang: boolean
        haidi: number; tianhu: number
      }): Parameters
      hule(hand: Hand, ron: string | null, params: Parameters): {
        defen: number; fenpei?: number[]; fanshu?: number; fu?: number; damanguan?: number
        hupai?: { name: string; fanshu: number | string }[]
      } | undefined
    }
  }
  export default core
}
