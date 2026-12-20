import express from "express";
import crypto from "node:crypto";

const app = express();
app.use(express.json({ limit: "1mb" }));
const PORT = process.env.PORT || 10000;
const jobs = new Map();
const allowedOrigin = process.env.FRONTEND_ORIGIN || "https://theend-ai.onrender.com";
app.use((req,res,next) => {
  const origin = req.headers.origin;
  if (!origin || origin === allowedOrigin) res.setHeader("Access-Control-Allow-Origin", origin || allowedOrigin);
  res.setHeader("Vary","Origin");
  res.setHeader("Access-Control-Allow-Headers","Content-Type,Authorization");
  res.setHeader("Access-Control-Allow-Methods","GET,POST,OPTIONS");
  if(req.method==="OPTIONS") return res.sendStatus(204);
  next();
});
app.get("/healthz",(req,res)=>res.json({ok:true,service:"TheEnd AI",version:"0.1.0",modelConfigured:Boolean(process.env.OPENAI_API_KEY),jobs:jobs.size}));
app.get("/api/status",(req,res)=>res.json({ready:true,modelConfigured:Boolean(process.env.OPENAI_API_KEY),executor:"planning-only",message:process.env.OPENAI_API_KEY?"Модель подключена; выполнение инструментов ещё требует настройки.":"Нужен ключ модели OPENAI_API_KEY. Без него агент не может рассуждать и выполнять запросы."}));
app.post("/api/tasks",async(req,res)=>{
  const task=String(req.body?.task||"").trim();
  if(!task) return res.status(400).json({error:"Напиши задачу."});
  if(task.length>12000) return res.status(413).json({error:"Задача слишком длинная (максимум 12 000 символов)."});
  const id=crypto.randomUUID();
  const job={id,task,status:"queued",createdAt:new Date().toISOString(),plan:null,result:null};
  jobs.set(id,job);
  if(!process.env.OPENAI_API_KEY){
    job.status="blocked";
    job.result="Сервер принял задачу, но ИИ-модель не подключена. Для следующего этапа нужен API-доступ к модели (OPENAI_API_KEY). Исполнение пока не запускалось.";
    return res.status(202).json(job);
  }
  job.status="planning";
  try{
    const response=await fetch("https://api.openai.com/v1/responses",{
      method:"POST",
      headers:{Authorization:"Bearer "+process.env.OPENAI_API_KEY,"Content-Type":"application/json"},
      body:JSON.stringify({model:process.env.OPENAI_MODEL||"gpt-4.1-mini",input:[
        {role:"system",content:"Ты планировщик задач платформы TheEnd AI. Не утверждай, что выполнил действия или создал файлы. Составь конкретный безопасный план выполнения. Выводи кратко по-русски: цель, шаги, необходимые инструменты, ограничения и критерии проверки. Не предлагай опасные или незаконные действия."},
        {role:"user",content:task}
      ]})
    });
    const data=await response.json();
    if(!response.ok) throw new Error(data?.error?.message||"Ошибка API модели");
    const textOut=(data.output||[]).flatMap(x=>x.content||[]).filter(x=>x.type==="output_text").map(x=>x.text).join("\n");
    job.plan=textOut||"Модель не вернула текстовый план.";
    job.status="planned";
    job.result="План подготовлен. Инструменты исполнения ещё не подключены; никаких внешних действий не выполнялось.";
  }catch(e){job.status="error";job.result=String(e.message||e).slice(0,500);}
  res.status(202).json(job);
});
app.get("/api/tasks/:id",(req,res)=>{
  const job=jobs.get(req.params.id);
  if(!job)return res.status(404).json({error:"Задача не найдена или срок хранения истёк."});
  res.json(job);
});
app.listen(PORT,()=>console.log("TheEnd AI API listening on "+PORT));
