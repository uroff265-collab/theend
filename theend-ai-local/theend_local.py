#!/usr/bin/env python3
"""TheEnd AI local runner. Uses Ollama on this Windows PC; no paid API."""
import ast, json, os, pathlib, threading, urllib.request, urllib.error, datetime, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST="127.0.0.1"; PORT=8765
MODEL=os.environ.get("THEEND_MODEL","qwen2.5:7b")
ROOT=pathlib.Path.home()/"TheEndAI_Workspace"
ROOT.mkdir(parents=True,exist_ok=True)
ORIGIN="https://theend-ai.onrender.com"

TOOLS=[
 {"type":"function","function":{"name":"calculate","description":"Safely calculate a mathematical expression.","parameters":{"type":"object","properties":{"expression":{"type":"string"}},"required":["expression"]}}},
 {"type":"function","function":{"name":"create_text_file","description":"Create a UTF-8 text file inside TheEndAI_Workspace. Return its path.","parameters":{"type":"object","properties":{"filename":{"type":"string"},"content":{"type":"string"}},"required":["filename","content"]}}},
 {"type":"function","function":{"name":"list_workspace_files","description":"List files in TheEndAI_Workspace.","parameters":{"type":"object","properties":{}}}},
 {"type":"function","function":{"name":"read_text_file","description":"Read a UTF-8 text file from TheEndAI_Workspace.","parameters":{"type":"object","properties":{"filename":{"type":"string"}},"required":["filename"]}}},
 {"type":"function","function":{"name":"get_current_time","description":"Get current local date and time.","parameters":{"type":"object","properties":{}}}}
]
def safe_path(name):
 p=(ROOT/name).resolve()
 if ROOT.resolve() not in p.parents: raise ValueError("Разрешены только файлы внутри TheEndAI_Workspace.")
 return p
def calc(expr):
 tree=ast.parse(expr,mode="eval")
 allowed=(ast.Expression,ast.Constant,ast.BinOp,ast.UnaryOp,ast.Add,ast.Sub,ast.Mult,ast.Div,ast.FloorDiv,ast.Mod,ast.Pow,ast.USub,ast.UAdd,ast.Load)
 if any(not isinstance(n,allowed) for n in ast.walk(tree)): raise ValueError("Недопустимое выражение.")
 val=eval(compile(tree,"<calc>","eval"),{"__builtins__":{}},{})
 if not isinstance(val,(int,float)) or abs(val)>1e100: raise ValueError("Недопустимый результат.")
 return {"result":val}
def run_tool(name,args):
 if name=="calculate": return calc(args["expression"])
 if name=="create_text_file":
  p=safe_path(args["filename"]); p.parent.mkdir(parents=True,exist_ok=True); p.write_text(args["content"],encoding="utf-8"); return {"created":True,"path":str(p),"bytes":p.stat().st_size}
 if name=="list_workspace_files": return {"files":[str(p.relative_to(ROOT)) for p in ROOT.rglob("*") if p.is_file()][:500],"workspace":str(ROOT)}
 if name=="read_text_file":
  p=safe_path(args["filename"])
  if p.stat().st_size>1_000_000: raise ValueError("Файл больше 1 МБ.")
  return {"content":p.read_text(encoding="utf-8")}
 if name=="get_current_time": return {"local_time":datetime.datetime.now().astimezone().isoformat()}
 raise ValueError("Инструмент не разрешён.")
def ollama_chat(messages):
 body=json.dumps({"model":MODEL,"messages":messages,"tools":TOOLS,"stream":False}).encode()
 req=urllib.request.Request("http://127.0.0.1:11434/api/chat",data=body,headers={"Content-Type":"application/json"})
 with urllib.request.urlopen(req,timeout=600) as r: return json.loads(r.read())
def execute(task):
 messages=[
  {"role":"system","content":"Ты TheEnd AI — автономный исполнитель задач. Отвечай по-русски. Разбей задачу на шаги и выполняй её инструментами, когда это полезно. Доступны только безопасные инструменты: расчёты; создание, чтение и просмотр файлов в папке TheEndAI_Workspace; текущее время. Не заявляй, что сделал то, чего инструмент не подтвердил. Не пытайся выполнять произвольные команды ОС, сетевые запросы, удаление файлов или менять настройки компьютера. Если задача требует недоступных возможностей, честно объясни это и выполни доступную часть."},
  {"role":"user","content":task}
 ]
 actions=[]
 for _ in range(8):
  result=ollama_chat(messages); msg=result.get("message",{}); messages.append(msg)
  calls=msg.get("tool_calls",[])
  if not calls: return {"status":"completed","result":msg.get("content",""),"actions":actions,"workspace":str(ROOT)}
  for call in calls:
   fn=call.get("function",{}); name=fn.get("name",""); args=fn.get("arguments",{})
   try: out=run_tool(name,args)
   except Exception as e: out={"error":str(e)}
   actions.append({"tool":name,"result":out})
   messages.append({"role":"tool","content":json.dumps(out,ensure_ascii=False),"name":name})
 return {"status":"completed","result":"Достигнут лимит 8 циклов инструментов.\n"+(messages[-1].get("content","") if messages else ""),"actions":actions,"workspace":str(ROOT)}

class Handler(BaseHTTPRequestHandler):
 def send_json(self,code,obj):
  data=json.dumps(obj,ensure_ascii=False).encode()
  self.send_response(code); self.send_header("Content-Type","application/json; charset=utf-8"); self.send_header("Content-Length",str(len(data))); self.send_header("Access-Control-Allow-Origin",ORIGIN); self.send_header("Access-Control-Allow-Methods","GET, POST, OPTIONS"); self.send_header("Access-Control-Allow-Headers","Content-Type"); self.end_headers(); self.wfile.write(data)
 def do_OPTIONS(self): self.send_json(204,{})
 def do_GET(self):
  if self.path=="/api/status":
   try:
    req=urllib.request.Request("http://127.0.0.1:11434/api/tags")
    with urllib.request.urlopen(req,timeout=3) as r: tags=json.loads(r.read()).get("models",[])
    ready=any(x.get("name","").startswith(MODEL) for x in tags)
    self.send_json(200,{"ready":True,"engine":"Ollama local","model":MODEL,"modelInstalled":ready,"workspace":str(ROOT),"message":"Локальный исполнитель запущен."})
   except Exception as e: self.send_json(200,{"ready":False,"engine":"Ollama local","model":MODEL,"message":"Ollama не отвечает. Запусти Ollama и повтори."})
  else: self.send_json(404,{"error":"Not found"})
 def do_POST(self):
  if self.path!="/api/tasks": return self.send_json(404,{"error":"Not found"})
  try:
   length=int(self.headers.get("Content-Length","0"))
   if length>200000: return self.send_json(413,{"error":"Задача слишком большая."})
   task=json.loads(self.rfile.read(length)).get("task","").strip()
   if not task: return self.send_json(400,{"error":"Напиши задачу."})
   result=execute(task); self.send_json(200,result)
  except urllib.error.URLError as e: self.send_json(503,{"error":"Не удалось подключиться к Ollama. Убедись, что Ollama запущена и модель загружена."})
  except Exception as e: self.send_json(500,{"error":str(e)})
 def log_message(self,*a): pass

if __name__=="__main__":
 print("TheEnd AI local runner: http://127.0.0.1:8765")
 print("Workspace:",ROOT)
 ThreadingHTTPServer((HOST,PORT),Handler).serve_forever()
