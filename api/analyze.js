// Vercel Serverless Function - 飞书股票分析助手                                                                      
  const DEEPSEEK_BASE_URL = 'https://api.deepseek.com/v1';                                                              
  const FEISHU_OPEN_API = 'https://open.feishu.cn/open-apis';                                                           
                                                                                                                        
  module.exports = async (req, res) => {                                                                                
    // 飞书 Challenge 验证                                                                                              
    if (req.body && req.body.challenge) {                                                                               
      return res.json({ challenge: req.body.challenge });                                                               
    }                                                                                                                   
                                                                                                                        
    // 只处理 POST 请求                                                                                                 
    if (req.method !== 'POST') {                                                                                        
      return res.send('ok');                                                                                            
    }                                                                                                                   
                                                                                                                        
    const header = req.body?.header;                                                                                    
    if (!header || header.event_type !== 'im.message.receive_v1') {                                                     
      return res.send('ok');                                                                                            
    }                                                                                                                   
                                                                                                                        
    const message = req.body?.event?.message;                                                                           
    if (!message || message.message_type !== 'text') {                                                                  
      return res.send('ok');                                                                                            
    }                                                                                                                   
                                                                                                                        
    const content = JSON.parse(message.content);                                                                        
    const text = content.text || '';                                                                                    
    const cleaned = text.replace(/@_\w+\s*/g, '').trim();                                                               
    const stockMatch = cleaned.match(/\b\d{6}\b/);                                                                      
    const stockCode = stockMatch ? stockMatch[0] : null;                                                                
                                                                                                                        
    if (!stockCode) {                                                                                                   
      await replyToFeishu(message, '📈 请在 @我 后面输入股票代码，例如：@股票分析助手 600206');                         
      return res.send('ok');                                                                                            
    }                                                                                                                   
                                                                                                                        
    try {                                                                                                               
      const stockData = await fetchStockData(stockCode);                                                                
      const analysis = await analyzeWithDeepSeek(stockCode, stockData);                                                 
      await replyToFeishu(message, `📊 ${stockData.name} (${stockCode})\n\n${analysis}`);                               
    } catch (error) {                                                                                                   
      await replyToFeishu(message, `❌ 分析失败：${error.message}`);                                                    
    }                                                                                                                   
                                                                                                                        
    res.send('ok');                                                                                                     
  };                                                                                                                    
                                                                                                                        
  async function fetchStockData(code) {                                                                                 
    const market = code.startsWith('6') ? 'sh' : 'sz';                                                                  
    const resp = await fetch(`https://qt.gtimg.cn/q=${market}${code}`, {                                                
      headers: { 'User-Agent': 'Mozilla/5.0' }                                                                          
    });                                                                                                                 
    const text = await resp.text();                                                                                     
    const match = text.match(/"(.+)"/);                                                                                 
    if (!match) throw new Error('查不到该股票');                                                                        
                                                                                                                        
    const f = match[1].split('~');                                                                                      
    const name = f[1];                                                                                                  
    const price = parseFloat(f[3]);                                                                                     
    const lastClose = parseFloat(f[4]);                                                                                 
    const open = parseFloat(f[5]);                                                                                      
    const high = parseFloat(f[33]);                                                                                     
    const low = parseFloat(f[34]);                                                                                      
    const amount = parseFloat(f[37]) || 0;                                                                              
    const change = price - lastClose;                                                                                   
    const changePercent = (change / lastClose * 100);                                                                   
                                                                                                                        
    return { code, name, price, lastClose, open, high, low,                                                             
      change: change.toFixed(2), changePercent: changePercent.toFixed(2),                                               
      amount: (amount / 100000000).toFixed(2) };                                                                        
  }                                                                                                                     
                                                                                                                        
  async function analyzeWithDeepSeek(code, data) {                                                                      
    const resp = await fetch(`${DEEPSEEK_BASE_URL}/chat/completions`, {                                                 
      method: 'POST',                                                                                                   
      headers: {                                                                                                        
        'Content-Type': 'application/json',                                                                             
        'Authorization': `Bearer ${process.env.DEEPSEEK_API_KEY}`                                                       
      },                                                                                                                
      body: JSON.stringify({                                                                                            
        model: 'deepseek-chat',                                                                                         
        messages: [                                                                                                     
          { role: 'system', content: '你是一个简洁专业的A股分析师，回答不超过200字。' },                                
          { role: 'user', content: `分析以下股票：                                                                      
                                                                                                                        
  股票：${data.name}（${data.code}）                                                                                    
  最新价：${data.price} 元                                                                                              
  今开：${data.open}  最高：${data.high}  最低：${data.low}                                                             
  涨跌幅：${data.changePercent}%                                                                                        
  成交额：${data.amount} 亿                                                                                             
                                                                                                                        
  请给出：1.走势判断（看多/看空/震荡）2.评分 3.简要点评 4.支撑位/阻力位 5.风险提示` }                                   
        ],                                                                                                              
        temperature: 0.7,                                                                                               
        max_tokens: 500                                                                                                 
      })                                                                                                                
    });                                                                                                                 
                                                                                                                        
    const result = await resp.json();                                                                                   
    if (!result.choices) throw new Error('AI分析失败');                                                                 
    return result.choices[0].message.content;                                                                           
  }                                                                                                                     
                                                                                                                        
  async function replyToFeishu(message, content) {                                                                      
    const tokenResp = await fetch(`${FEISHU_OPEN_API}/auth/v3/tenant_access_token/internal`, {                          
      method: 'POST',                                                                                                   
      headers: { 'Content-Type': 'application/json' },                                                                  
      body: JSON.stringify({                                                                                            
        app_id: process.env.FEISHU_APP_ID,                                                                              
        app_secret: process.env.FEISHU_APP_SECRET                                                                       
      })                                                                                                                
    });                                                                                                                 
    const tokenData = await tokenResp.json();                                                                           
    if (!tokenData.tenant_access_token) return;                                                                         
                                                                                                                        
    await fetch(`${FEISHU_OPEN_API}/im/v1/messages/${message.message_id}/reply`, {                                      
      method: 'POST',                                                                                                   
      headers: {                                                                                                        
        'Content-Type': 'application/json',                                                                             
        'Authorization': `Bearer ${tokenData.tenant_access_token}`                                                      
      },                                                                                                                
      body: JSON.stringify({                                                                                            
        content: JSON.stringify({ text: content }),                                                                     
        msg_type: 'text'                                                                                                
      })                                                                                                                
    });                                                                                                                 
  }                
