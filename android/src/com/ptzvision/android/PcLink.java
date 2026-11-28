package com.ptzvision.android;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.spec.MGF1ParameterSpec;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.function.Consumer;
import java.util.function.BooleanSupplier;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.OAEPParameterSpec;
import javax.crypto.spec.PSource;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;
import org.json.JSONObject;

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
        return exchange(host,port,path,post,time,n,signature);
    }
    private static String exchange(String host,int port,String path,boolean post,String time,String nonce,String signature)throws Exception{
        HttpURLConnection c=(HttpURLConnection)new URL("http://"+host+":"+port+path).openConnection();
        c.setConnectTimeout(2500);c.setReadTimeout(8000);c.setInstanceFollowRedirects(false);c.setRequestMethod(post?"POST":"GET");
        if(signature!=null){
            c.setRequestProperty("X-PTZ-Time",time);c.setRequestProperty("X-PTZ-Nonce",nonce);c.setRequestProperty("X-PTZ-Signature",signature);
        }
        c.setRequestProperty("Accept","application/json");
        try{
            int status=c.getResponseCode();if(status>=300&&status<400)throw new IOException("O computador redirecionou a conexão. Confira o IP e a porta.");
            InputStream stream=status>=400?c.getErrorStream():c.getInputStream();if(stream==null)throw new IOException("O computador não respondeu.");
            ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buf=new byte[4096];int count;
            try(InputStream in=stream){while((count=in.read(buf))!=-1){out.write(buf,0,count);if(out.size()>1048576)throw new IOException("Resposta inválida do computador.");}}
            String body=new String(out.toByteArray(),StandardCharsets.UTF_8);
            if(status!=200&&signature==null){
                String message=new JSONObject(body).optString("error","Pareamento indisponível.");
                throw new IOException(message);
            }
            if(status!=200)throw new IOException(status==401?"Chave incorreta ou horários diferentes. Confira a chave e o horário automático.":status==403?"Ative o acesso pelo celular no computador e use a mesma rede local.":"O computador recusou o comando ("+status+").");
            return body;
        }catch(SocketTimeoutException e){throw new IOException("O computador demorou a responder. Confira o Wi-Fi e o firewall da rede privada.");}
        catch(ConnectException e){throw new IOException("Não foi possível conectar ao PC. Ative o acesso pelo celular e confira IP, porta e firewall.");}
        finally{c.disconnect();}
    }
    static JSONObject discover()throws Exception{
        byte[] probe="PTZVISION-PC/1".getBytes(StandardCharsets.US_ASCII);
        LinkedHashMap<String,JSONObject> found=new LinkedHashMap<>();
        try(DatagramSocket socket=new DatagramSocket()){
            socket.setBroadcast(true);
            socket.send(new DatagramPacket(probe,probe.length,InetAddress.getByName("255.255.255.255"),8759));
            java.util.Enumeration<NetworkInterface> interfaces=NetworkInterface.getNetworkInterfaces();
            while(interfaces!=null&&interfaces.hasMoreElements()){
                for(InterfaceAddress address:interfaces.nextElement().getInterfaceAddresses()){
                    InetAddress broadcast=address.getBroadcast();
                    if(broadcast==null||!privateHost(broadcast.getHostAddress()))continue;
                    try{socket.send(new DatagramPacket(probe,probe.length,broadcast,8759));}catch(IOException ignored){}
                }
            }
            DatagramPacket packet=new DatagramPacket(new byte[1024],1024);
            long deadline=android.os.SystemClock.elapsedRealtime()+1900,remaining;
            while((remaining=deadline-android.os.SystemClock.elapsedRealtime())>0&&found.size()<48){
                socket.setSoTimeout((int)remaining);
                packet.setLength(packet.getData().length);
                try{socket.receive(packet);}catch(SocketTimeoutException done){break;}
                try{
                    String host=packet.getAddress().getHostAddress();
                    JSONObject data=new JSONObject(new String(packet.getData(),packet.getOffset(),packet.getLength(),StandardCharsets.UTF_8));
                    int port=data.getInt("port");
                    if(!privateHost(host)||!"PTZVISION-PC/1".equals(data.optString("service"))||port!=packet.getPort())continue;
                    found.put(host+":"+port,new JSONObject().put("host",host).put("port",port).put("name",data.optString("name","PTZ Vision")));
                }catch(Exception invalidReply){/* Skip unrelated UDP traffic. */}
            }
        }
        return new JSONObject().put("computers",new JSONArray(found.values()));
    }
    static String pair(String host,int port,Consumer<String> showCode,BooleanSupplier active)throws Exception{
        if(!privateHost(host)||port<1||port>65535)throw new IOException("Selecione um computador da rede local.");
        KeyPairGenerator generator=KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        KeyPair keys=generator.generateKeyPair();
        byte[] random=new byte[16];new SecureRandom().nextBytes(random);
        String id=hex(random);
        String encoded=Base64.getUrlEncoder().withoutPadding().encodeToString(keys.getPublic().getEncoded());
        byte[] hash=MessageDigest.getInstance("SHA-256").digest((id+":"+encoded).getBytes(StandardCharsets.US_ASCII));
        long value=java.nio.ByteBuffer.wrap(hash).getInt()&0xffffffffL;
        exchange(host,port,"/pair/start?id="+id+"&public="+encoded,true,null,null,null);
        showCode.accept(String.format(java.util.Locale.ROOT,"%06d",value%1000000));
        long deadline=android.os.SystemClock.elapsedRealtime()+120000;
        while(active.getAsBoolean()&&android.os.SystemClock.elapsedRealtime()<deadline){
            JSONObject result=new JSONObject(exchange(host,port,"/pair/status?id="+id,false,null,null,null));
            if("approved".equals(result.optString("state"))&&active.getAsBoolean()){
                Cipher cipher=Cipher.getInstance("RSA/ECB/OAEPWithSHA-256AndMGF1Padding");
                cipher.init(Cipher.DECRYPT_MODE,keys.getPrivate(),new OAEPParameterSpec("SHA-256","MGF1",MGF1ParameterSpec.SHA256,PSource.PSpecified.DEFAULT));
                String key=new String(cipher.doFinal(Base64.getDecoder().decode(result.getString("encrypted"))),StandardCharsets.US_ASCII);
                if(key.matches("[a-f0-9]{64}"))return key;
                break;
            }
            Thread.sleep(800);
        }
        throw new IOException("Pareamento cancelado ou expirado.");
    }
}
