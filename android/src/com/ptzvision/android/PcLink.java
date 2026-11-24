package com.ptzvision.android;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

final class PcLink {
    static boolean privateHost(String host){
        String[] a=host.split("\\.",-1);if(a.length!=4)return false;int[] n=new int[4];
        for(int i=0;i<4;i++){if(!a[i].matches("0|[1-9][0-9]{0,2}"))return false;try{n[i]=Integer.parseInt(a[i]);}catch(Exception e){return false;}if(n[i]>255)return false;}
        return n[0]==10||n[0]==127||(n[0]==192&&n[1]==168)||(n[0]==172&&n[1]>=16&&n[1]<=31);
    }
    private static String hex(byte[] bytes){StringBuilder out=new StringBuilder();for(byte b:bytes)out.append(String.format(java.util.Locale.ROOT,"%02x",b&255));return out.toString();}
    static String request(String host,int port,String key,String path,boolean post)throws Exception{
        if(!privateHost(host)||port<1||port>65535||!key.matches("[a-f0-9]{64}")||!path.startsWith("/")||path.startsWith("//")||path.length()>4096||path.contains("\r")||path.contains("\n"))throw new IOException("Confira o IP local do computador, a porta e a chave de conexão.");
        String method=post?"POST":"GET",time=Long.toString(System.currentTimeMillis());byte[] nonce=new byte[16];new SecureRandom().nextBytes(nonce);String n=hex(nonce);
        Mac mac=Mac.getInstance("HmacSHA256");mac.init(new SecretKeySpec(key.getBytes(StandardCharsets.UTF_8),"HmacSHA256"));
        String signature=hex(mac.doFinal((method+"\n"+path+"\n"+time+"\n"+n).getBytes(StandardCharsets.UTF_8)));
        HttpURLConnection c=(HttpURLConnection)new URL("http://"+host+":"+port+path).openConnection();
        c.setConnectTimeout(2500);c.setReadTimeout(8000);c.setInstanceFollowRedirects(false);c.setRequestMethod(method);
        c.setRequestProperty("X-PTZ-Time",time);c.setRequestProperty("X-PTZ-Nonce",n);c.setRequestProperty("X-PTZ-Signature",signature);
        c.setRequestProperty("Accept","application/json");
        try{
            int status=c.getResponseCode();if(status>=300&&status<400)throw new IOException("O computador redirecionou a conexão. Confira o IP e a porta.");
            InputStream stream=status>=400?c.getErrorStream():c.getInputStream();if(stream==null)throw new IOException("O computador não respondeu.");
            ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buf=new byte[4096];int count;
            try(InputStream in=stream){while((count=in.read(buf))!=-1){out.write(buf,0,count);if(out.size()>1048576)throw new IOException("Resposta inválida do computador.");}}
            String body=new String(out.toByteArray(),StandardCharsets.UTF_8);
            if(status!=200)throw new IOException(status==401?"Chave incorreta ou horários diferentes. Confira a chave e o horário automático.":status==403?"Ative o acesso pelo celular no computador e use a mesma rede local.":"O computador recusou o comando ("+status+").");
            return body;
        }catch(SocketTimeoutException e){throw new IOException("O computador demorou a responder. Confira o Wi-Fi e o firewall da rede privada.");}
        catch(ConnectException e){throw new IOException("Não foi possível conectar ao PC. Ative o acesso pelo celular e confira IP, porta e firewall.");}
        finally{c.disconnect();}
    }
}
