package com.ptzvision.android;
import android.content.Context;
import android.content.SharedPreferences;
import org.json.*;
import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.regex.*;

final class UpdateChecker {
    private static final String REPO="LuksMoreira/ptz-vision";
    private final SharedPreferences prefs;
    private final String current;
    private JSONObject state=new JSONObject();
    UpdateChecker(Context context)throws Exception{
        prefs=context.getSharedPreferences("updates",0);current=context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName;
        state.put("available",false).put("message","Verificação automática desativada. Disponível quando o GitHub estiver público.");
    }
    synchronized JSONObject read(){try{return new JSONObject(state.toString()).put("enabled",prefs.getBoolean("enabled",false)).put("current",current);}catch(Exception e){return new JSONObject();}}
    synchronized JSONObject configure(boolean enabled)throws Exception{if(!prefs.edit().putBoolean("enabled",enabled).commit())throw new IOException("Não foi possível salvar a preferência.");return read();}
    static boolean newer(String a,String b){
        if(!a.matches("(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)")||!b.matches("(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)"))return false;
        String[] x=a.split("\\."),y=b.split("\\.");try{for(int i=0;i<3;i++){long m=Long.parseLong(x[i]),n=Long.parseLong(y[i]);if(m!=n)return m>n;}}catch(Exception e){return false;}return false;
    }
    JSONObject check(){JSONObject next=new JSONObject();HttpURLConnection c=null;
        try{
            c=(HttpURLConnection)new URL("https://api.github.com/repos/"+REPO+"/releases/latest").openConnection();c.setInstanceFollowRedirects(false);c.setConnectTimeout(3500);c.setReadTimeout(3500);
            c.setRequestProperty("Accept","application/vnd.github+json");c.setRequestProperty("User-Agent","PTZ-Vision-Android");c.setRequestProperty("X-GitHub-Api-Version","2022-11-28");
            int status=c.getResponseCode();if(status!=200)throw new IOException(status==404?"Repositório privado ou release indisponível. Ative esta opção quando o GitHub estiver público.":status==403||status==429?"Limite de consultas do GitHub atingido. Tente mais tarde.":"Não foi possível consultar o GitHub.");
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();byte[] buffer=new byte[4096];int count;try(InputStream in=c.getInputStream()){while((count=in.read(buffer))!=-1){bytes.write(buffer,0,count);if(bytes.size()>1048576)throw new IOException("Resposta inválida do GitHub.");}}
            JSONObject release=new JSONObject(new String(bytes.toByteArray(),StandardCharsets.UTF_8));String tag=release.optString("tag_name");
            Matcher match=Pattern.compile("<!-- ptz-vision-update ([^\\r\\n]+) -->").matcher(release.optString("body"));
            if(release.optBoolean("draft")||release.optBoolean("prerelease")||!tag.matches("v[0-9]+\\.[0-9]+\\.[0-9]+")||!match.find())throw new IOException("Esta release não informa uma versão estável para Android.");
            String version=new JSONObject(match.group(1)).optString("android");boolean asset=false;JSONArray assets=release.optJSONArray("assets");if(assets!=null)for(int i=0;i<assets.length();i++)if(assets.getJSONObject(i).optString("name").equals("PTZ-Vision-Android.apk"))asset=true;
            if(!asset||!version.matches("[0-9]+\\.[0-9]+\\.[0-9]+"))throw new IOException("Nenhum APK estável disponível nesta release.");
            boolean available=newer(version,current);next.put("available",available).put("latest",version).put("url","https://github.com/"+REPO+"/releases/tag/"+tag).put("message",available?"Versão "+version+" disponível.":"Você está usando a versão mais recente disponível.");
        }catch(Exception e){try{next=new JSONObject().put("available",false).put("message",e instanceof IOException?e.getMessage():"Não foi possível consultar o GitHub. Seus controles continuam disponíveis.");}catch(Exception ignored){}}
        finally{if(c!=null)c.disconnect();}
        synchronized(this){state=next;return read();}
    }
    synchronized String releaseUrl(){return state.optBoolean("available")?state.optString("url",""):"";}
}
