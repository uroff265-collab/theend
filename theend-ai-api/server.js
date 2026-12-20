import express from "express";
import crypto from "node:crypto";
import { evaluate } from "mathjs";

const app = express();
app.use(express.json({limit:"1mb"}));
const PORT=process.env.PORT||10000;
const jobs=new Map(), artifacts=new Map();
const ORIGIN=process.env.FRONTEND_ORIGIN||"https://theend-ai.onrender.com";
app.use((req,res,next)=>{
  const origin=req.headers.origin;
  if(!origin||origin===ORIGIN)res.setHeader("Access-Control-Allow-Origin",origin||ORIGIN);
  res.setHeader("Vary","Origin");
  res.setHeader("Access-Control-Allow-Headers","Content-Type,Authorization");
  res.setHeader("Access-Control-Allow-Methods","GET,POST,OPTIONS");
  if(req.method==="OPTIONS")return res.sendStatus(204);
  next();
});
const toolDefs=[
 {type:"function",name:"calculate",description:"Вычисляет арифметическое выражение. Только числа и арифметические операции.",parameters:{type:"object",properties:{expression:{type:"string"}},required:["expression"],additionalProperties:false},strict:true},
 {type:"function",name:"create_text_artifact",description:"Создаёт текстовый файл с готовым содержимым и возвращает ссылку для скачивания.",parameters:{type:"object",properties:{filename:{type:"string"},content:{type:"string"}},required:["filename","content"],additionalProperties:false},strict:true},
 {type:"function",name:"get_current_time",description:"Возвращает текущее время UTC.",parameters:{type:"object",properties:{},required:[],additionalProperties:false},strict:true}
];
function runTool(name,args){
 if(name==="calculate"){
   const expr=String(args.expression||"");
   if(expr.length>200||!/^[0-9+\-*/().,%\s]+$/.test(expr))throw Error("Разрешены только числа и арифметические знаки.");
   const value=evaluate(expr);
   if(typeof value!=="number"||!Number.isFinite(value))throw Error("Выражение не вернуло конечное число.");
   return {value};
 }
 if(name==="create_text_artifact"){
   const filename=String(args.filename||"result.txt").replace(/[^a-zA-Z0-9а-яА-ЯёЁ._-]/g,"_").slice(0,80)||"result.txt";
   const content=String(args.content||"");
   if(content.length>500000)throw Error("Файл превышает лимит 500 КБ.");
   const id=crypto.randomUUID();
   artifacts.set(id,{filename,content,createdAt:new Date().toISOString()});
   return {filename,downloadUrl:"/api/artifacts/"+id,bytes:Buffer.byteLength(content,"utf8")};
 }
 if(name==="get_current_time")return {utc:new Date().toISOString()};
 throw Error("Инструмент не разрешён.");
}
app.get("/healthz",(req,res)=>res.json({ok:true,service:"TheEnd AI API",version:"0.2.0",modelConfigured:Boolean(process.env.OPENAI_API_KEY),tools:toolDefs.map(t=>t.name)}));
app.get("/api/status",(req,res)=>res.json({ready:true,modelConfigured:Boolean(process.env.OPENAI_API_KEY),executor:process.env.OPENAI_API_KEY?"tool-loop-enabled":"waiting-for-model-key",tools:toolDefs.map(t=>t.name),message:process.env.OPENAI_API_KEY?"ИИ-модель и базовые инструменты доступны.":"Нужен серверный ключ OPENAI_API_KEY для запуска ИИ-агента."}));
app.post("/api/tasks",async(req,res)=>{
 const task=String(req.body?.task||"").trim();
 if(!task)return res.status(400).json({error:"Напиши задачу."});
 if(task.length>12000)return res.status(413).json({error:"Задача слишком длинная (максимум 12 000 символов)."});
 const id=crypto.randomUUID();
 const job={id,task,status:"queued",createdAt:new Date().toISOString(),plan:null,result:null,artifacts:[]};
 jobs.set(id,job);
 if(!process.env.OPENAI_API_KEY){
  job.status="blocked";
  job.result="Задача принята, но ИИ-модель не подключена. Исполнение не запускалось. Нужен OPENAI_API_KEY в настройках сервера.";
  return res.status(202).json(job);
 }
 job.status="running";
 res.status(202).json(job);
 try{
  let input=[
   {role:"system",content:"Ты TheEnd AI — автономный исполнитель. Выполняй задачу доступными инструментами. Не утверждай, что создал файл, пока инструмент не подтвердил это. Доступны: calculate (арифметика), create_text_artifact (создание текстовых файлов), get_current_time. Если задача требует недоступных инструментов (например, видеогенерации, браузера или установки программ), прямо сообщи ограничение и не имитируй выполнение. Отвечай по-русски. Перед созданием текстового файла подготовь его содержимое и вызови инструмент."},
   {role:"user",content:task}
  ];
  let finalText="",calls=0;
  while(calls<8){
   const response=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{Authorization:"Bearer "+process.env.OPENAI_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({model:process.env.OPENAI_MODEL||"gpt-4.1-mini",input,tools:toolDefs,tool_choice:"auto"})});
   const data=await response.json();
   if(!response.ok)throw Error(data?.error?.message||"Ошибка API модели");
   input.push(...(data.output||[]));
   const functionCalls=(data.output||[]).filter(x=>x.type==="function_call");
   if(!functionCalls.length){finalText=(data.output||[]).flatMap(x=>x.content||[]).filter(x=>x.type==="output_text").map(x=>x.text).join("\n");break;}
   for(const call of functionCalls){
    calls++;
    let output;
    try{const args=JSON.parse(call.arguments||"{}");output=runTool(call.name,args);if(call.name==="create_text_artifact")job.artifacts.push(output);}
    catch(e){output={error:String(e.message||e)};}
    input.push({type:"function_call_output",call_id:call.call_id,output:JSON.stringify(output)});
   }
  }
  job.status="completed";job.plan=finalText||"Инструменты обработали запрос.";job.result=job.artifacts.length?"Созданы файлы. Ссылки приложены ниже.":job.plan;
 }catch(e){job.status="error";job.result=String(e.message||e).slice(0,1000);}
 job.finishedAt=new Date().toISOString();
});
app.get("/api/tasks/:id",(req,res)=>{const job=jobs.get(req.params.id);if(!job)return res.status(404).json({error:"Задача не найдена или срок хранения истёк."});res.json(job);});
app.get("/api/artifacts/:id",(req,res)=>{const a=artifacts.get(req.params.id);if(!a)return res.status(404).send("Файл не найден или срок хранения истёк.");res.setHeader("Content-Type","text/plain; charset=utf-8");res.setHeader("Content-Disposition",'attachment; filename="'+a.filename.replace(/"/g,"")+'"');res.send(a.content);});
app.listen(PORT,()=>console.log("TheEnd AI API listening on "+PORT));
