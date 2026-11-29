package com.ptzvision.android;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.regex.*;

/** HTTP Digest (MD5/SHA-256) and WS-Security UsernameToken for camera LAN services. */
public final class CameraHttp {
    private final String user,password;
    public CameraHttp(String user,String password){this.user=user;this.password=password;}
    public static String xml(String s){return s.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;").replace("\"","&quot;").replace("'","&apos;");}
    private static byte[] hash(String algorithm,byte[] b)throws Exception{return MessageDigest.getInstance(algorithm).digest(b);}
    private static String hex(byte[] b){StringBuilder s=new StringBuilder();for(byte x:b)s.append(String.format(Locale.ROOT,"%02x",x&255));return s.toString();}
    private static String digest(String alg,String s)throws Exception{return hex(hash(alg,s.getBytes(StandardCharsets.UTF_8)));}
    public String security()throws Exception{
        if(user.isEmpty())return "";
        byte[] nonce=new byte[20];new SecureRandom().nextBytes(nonce);
        SimpleDateFormat fmt=new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",Locale.US);fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
        String created=fmt.format(new Date());
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();bytes.write(nonce);bytes.write(created.getBytes(StandardCharsets.UTF_8));bytes.write(password.getBytes(StandardCharsets.UTF_8));
        String ns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-";
        return "<wsse:Security xmlns:wsse='"+ns+"wssecurity-secext-1.0.xsd' xmlns:wsu='"+ns+"wssecurity-utility-1.0.xsd'><wsse:UsernameToken><wsse:Username>"+xml(user)+"</wsse:Username><wsse:Password Type='"+ns+"username-token-profile-1.0#PasswordDigest'>"+Base64.getEncoder().encodeToString(hash("SHA-1",bytes.toByteArray()))+"</wsse:Password><wsse:Nonce EncodingType='"+ns+"soap-message-security-1.0#Base64Binary'>"+Base64.getEncoder().encodeToString(nonce)+"</wsse:Nonce><wsu:Created>"+created+"</wsu:Created></wsse:UsernameToken></wsse:Security>";
    }
    public String request(String endpoint,String action,String body)throws Exception{
        return new String(requestBytes(endpoint,action,body),StandardCharsets.UTF_8);
    }
    byte[] requestBytes(String endpoint,String action,String body)throws Exception{
        URL url=new URL(endpoint);
        String method=body==null?"GET":"POST", authorization=null;
        for(int attempt=0;attempt<2;attempt++) {
            HttpURLConnection c=(HttpURLConnection)url.openConnection();c.setConnectTimeout(1000);c.setReadTimeout(1200);c.setInstanceFollowRedirects(false);c.setRequestMethod(method);
            try {
                if(authorization!=null)c.setRequestProperty("Authorization",authorization);
                c.setRequestProperty("Connection","close");
                if(body!=null) {
                    c.setRequestProperty("Content-Type","application/soap+xml; charset=utf-8; action=\""+action+"\"");
                    c.setRequestProperty("SOAPAction","\""+action+"\"");c.setDoOutput(true);
                    byte[] payload=body.getBytes(StandardCharsets.UTF_8);c.setFixedLengthStreamingMode(payload.length);
                    try(OutputStream out=c.getOutputStream()){out.write(payload);}
                }
                int code=c.getResponseCode();
                if(code==401 && attempt==0 && !user.isEmpty()) {
                    authorization=authorization(c.getHeaderField("WWW-Authenticate"),method,url.getFile());continue;
                }
                InputStream input=code>=400?c.getErrorStream():c.getInputStream();
                ByteArrayOutputStream out=new ByteArrayOutputStream();
                if(input!=null)try(InputStream in=input){byte[] b=new byte[4096];int n;while((n=in.read(b))!=-1){out.write(b,0,n);if(out.size()>1024*1024)throw new IOException("Resposta da câmera muito grande.");}}
                if(code<200||code>=300)throw new IOException(code==401?"Usuário ou senha recusados pela câmera.":"Câmera respondeu HTTP "+code+". Confira serviço, credenciais e relógio da câmera.");
                return out.toByteArray();
            } finally {c.disconnect();}
        }
        throw new IOException("Falha na autenticação da câmera.");
    }
    private String authorization(String challenge,String method,String uri)throws Exception{
        if(challenge!=null&&challenge.regionMatches(true,0,"Basic ",0,6))
            return "Basic "+Base64.getEncoder().encodeToString((user+":"+password).getBytes(StandardCharsets.UTF_8));
        if(challenge==null||!challenge.regionMatches(true,0,"Digest ",0,7))throw new IOException("A câmera não oferece autenticação HTTP compatível.");
        Map<String,String> fields=new HashMap<>();
        Matcher m=Pattern.compile("(\\w+)=(?:\"([^\"]*)\"|([^,\\s]+))").matcher(challenge.substring(7));
        while(m.find())fields.put(m.group(1).toLowerCase(Locale.ROOT),m.group(2)!=null?m.group(2):m.group(3));
        String algorithm=fields.getOrDefault("algorithm","MD5"), base=algorithm.toUpperCase(Locale.ROOT).replace("-SESS","");
        if(!base.equals("MD5")&&!base.equals("SHA-256"))throw new IOException("Algoritmo Digest não suportado: "+algorithm);
        String realm=fields.get("realm"),nonce=fields.get("nonce"),cnonce=UUID.randomUUID().toString().replace("-","");
        if(realm==null||nonce==null)throw new IOException("Desafio Digest incompleto.");
        String a1=digest(base,user+":"+realm+":"+password);
        if(algorithm.toLowerCase(Locale.ROOT).endsWith("-sess"))a1=digest(base,a1+":"+nonce+":"+cnonce);
        String qop=fields.get("qop");
        if(qop!=null&&!Arrays.asList(qop.split("\\s*,\\s*")).contains("auth"))throw new IOException("A câmera exige um modo Digest não suportado.");
        String response=digest(base,a1+":"+nonce+":"+(qop==null?"":"00000001:"+cnonce+":auth:")+digest(base,method+":"+uri));
        String auth="Digest username=\""+quote(user)+"\", realm=\""+quote(realm)+"\", nonce=\""+quote(nonce)+"\", uri=\""+quote(uri)+"\", response=\""+response+"\", algorithm="+algorithm;
        if(qop!=null)auth+=", qop=auth, nc=00000001, cnonce=\""+cnonce+"\"";
        else if(algorithm.toLowerCase(Locale.ROOT).endsWith("-sess"))auth+=", cnonce=\""+cnonce+"\"";
        if(fields.containsKey("opaque"))auth+=", opaque=\""+quote(fields.get("opaque"))+"\"";
        return auth;
    }
    private static String quote(String s){return s.replace("\\","\\\\").replace("\"","\\\"").replace("\r","").replace("\n","");}
}

