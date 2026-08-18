setInterval(() => {
  let x = 0
  for (let i = 0; i < 2e6; i++) x += Math.sqrt(i)
  void x
}, 16)
