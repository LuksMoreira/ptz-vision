package com.ptzvision.android;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import org.json.*;
import java.io.*;
import java.security.KeyStore;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;

final class Controller {
    private final SharedPreferences prefs;
    private JSONObject connection;
    private JSONArray presets=new JSONArray();
    private String password="";
    private Visca visca;
    private Onvif onvif;
    private final Map<String,Long> moving=new HashMap<>();
    Controller(Context context)throws Exception {
        prefs=context.getSharedPreferences("ptz",0);
        connection=new JSONObject("{\"mode\":\"visca-tcp\",\"host\":\"192.168.1.100\",\"port\":5678,\"runpu\":false,\"username\":\"\"}");
        String saved=prefs.getString("state",null);
        if(saved!=null){JSONObject state=new JSONObject(decrypt(saved));connection=state.getJSONObject("connection");presets=state.getJSONArray("presets");password=state.optString("password","");}
        driver();
    }
    private javax.crypto.SecretKey key()throws Exception{
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
        if(!store.containsAlias("ptz-settings")){
            KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");
            gen.init(new KeyGenParameterSpec.Builder("ptz-settings",KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());gen.generateKey();
        }
        return (javax.crypto.SecretKey)store.getKey("ptz-settings",null);
    }
    private String encrypt(String plain)throws Exception{
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());
        return Base64.encodeToString(c.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(c.doFinal(plain.getBytes("UTF-8")),Base64.NO_WRAP);
    }
    private String decrypt(String value)throws Exception{
        String[] parts=value.split(":",2);Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(parts[0],Base64.NO_WRAP)));
        return new String(c.doFinal(Base64.decode(parts[1],Base64.NO_WRAP)),"UTF-8");
    }
    private void save(JSONObject c,JSONArray p,String pw)throws Exception{
        String state=new JSONObject().put("connection",c).put("presets",p).put("password",pw).toString();
        if(!prefs.edit().putString("state",encrypt(state)).commit())throw new IOException("Não foi possível salvar no tablet.");
    }
    private void driver()throws Exception{
        if(connection.optString("mode").equals("pc")){visca=null;onvif=null;return;}
        visca=new Visca(connection.getString("host"),connection.getInt("port"),connection.getString("mode"),connection.optInt("localPort",0));
        onvif=connection.getString("mode").equals("onvif")?new Onvif((connection.optBoolean("secure")?"https":"http")+"://"+connection.getString("host")+":"+connection.getInt("port")+connection.optString("endpoint","/onvif/device_service"),connection.optString("profile",""),connection.optString("username",""),password):null;
    }
    private JSONObject remote(String url,boolean post)throws Exception{return new JSONObject(PcLink.request(connection.getString("host"),connection.getInt("port"),password,url,post));}
    private String id(){return connection.optString("mode").equals("onvif")?"onvif:"+connection.optString("host")+":"+connection.optInt("port")+":"+connection.optString("profile"):connection.optString("host");}
    private JSONObject settings()throws Exception{return new JSONObject().put("camera",connection.getString("host")).put("id",id()).put("connection",new JSONObject(connection.toString())).put("hasPassword",!password.isEmpty()).put("configured",prefs.contains("state"));}
    private JSONObject presetList(boolean controllerSlots)throws Exception{
        String key=(controllerSlots?"controller:":"")+id();
        JSONArray list=new JSONArray();for(int i=0;i<presets.length();i++){JSONObject p=presets.getJSONObject(i);if(p.getString("camera").equals(key))list.put(new JSONObject().put("id",p.getString("id")).put("name",p.getString("name")));}
        return new JSONObject().put("camera",id()).put("presets",list);
    }
    private static String param(Uri u,String key){String s=u.getQueryParameter(key);return s==null?"":s;}
    private static int integer(Uri u,String key,int min,int max)throws Exception{int n=Integer.parseInt(param(u,key));if(n<min||n>max)throw new IOException("Valor inválido: "+key);return n;}
    private static boolean ipv4(String s){String[] parts=s.split("\\.",-1);if(parts.length!=4)return false;for(String p:parts)try{if(!p.matches("0|[1-9][0-9]{0,2}")||Integer.parseInt(p)>255)return false;}catch(Exception e){return false;}return true;}
    private String focusStatus()throws Exception{byte[] b=visca.send(true,9,4,0x38);return b.length==4?(b[2]==2?"auto":b[2]==3?"manual":null):null;}
    private int[] position(int register,int length)throws Exception{
        byte[] b=register==0?visca.send(true,9,6,0x12):visca.send(true,9,4,0x47);
        if(b.length!=length+3)throw new IOException("Posição VISCA inválida.");int[] values=new int[length];
        for(int i=0;i<length;i++){values[i]=b[i+2]&255;if(values[i]>15)throw new IOException("Posição VISCA inválida.");}return values;
    }
    private void move(String axis,String direction,int speed)throws Exception{
        if(onvif!=null)onvif.move(axis,direction,speed);
        else if(axis.equals("pan")) {
            int x=direction.equals("left")?1:direction.equals("right")?2:3;
            int y=direction.equals("up")?1:direction.equals("down")?2:3;
            visca.send(false,1,6,1,speed,Math.min(speed,18),x,y);
        } else {
            int dir=direction.equals("stop")?0:(direction.equals("in")||direction.equals("far")?0x20:0x30)+speed;
            visca.send(false,1,4,axis.equals("zoom")?7:8,dir);
        }
    }
    synchronized void stop()throws Exception{
        if(connection.optString("mode").equals("pc")){remote("/stop",true);return;}
        Set<String> axes=new HashSet<>(moving.keySet());
        if(onvif!=null){onvif.stop();moving.clear();return;}
        Exception failure=null;
        for(String axis:new String[]{"pan","zoom","focus"}){if(axis.equals("focus")&&!axes.contains(axis))continue;try{move(axis,"stop",1);moving.remove(axis);}catch(Exception e){failure=e;}}
        if(failure!=null)throw failure;
    }
    synchronized void expire(){long now=System.currentTimeMillis();for(String axis:new HashSet<>(moving.keySet()))if(now-moving.get(axis)>1300){try{move(axis,"stop",1);moving.remove(axis);}catch(Exception ignored){/* Retry until stop is acknowledged. */}}}
    interface PreviewRequest { JSONObject request(String path,boolean post)throws Exception; }
    synchronized PreviewRequest pcPreview()throws Exception{
        if(!connection.optString("mode").equals("pc"))return null;
        String host=connection.getString("host"),key=password;
        int port=connection.getInt("port");
        return (path,post)->new JSONObject(PcLink.request(host,port,key,path,post));
    }
    synchronized Onvif snapshotCamera()throws Exception{
        if(!connection.optString("mode").equals("onvif"))return null;
        String endpoint=(connection.optBoolean("secure")?"https":"http")+"://"+connection.getString("host")+":"
            +connection.getInt("port")+connection.getString("endpoint");
        return new Onvif(endpoint,connection.optString("profile"),connection.optString("username"),password);
    }
    synchronized String previewSource()throws Exception{
        if(connection.optString("mode").equals("pc"))throw new IOException("Controle pelo computador ativo. O vídeo da câmera USB continua no OBS; este modo transmite os comandos PTZ.");
        String source=connection.optString("streamUrl","").trim();
        if(source.isEmpty()){
            source=NetworkVideo.find(connection.getString("host"),connection.optString("endpoint","/onvif/device_service"),onvif==null?80:connection.getInt("port"),connection.optBoolean("secure"),connection.optString("username"),password);
            if(source.isEmpty())throw new IOException("Não foi encontrado vídeo RTSP H.264. Confira credenciais e habilite um stream H.264 na câmera.");
        }
        java.net.URI uri=new java.net.URI(source);
        if(!"rtsp".equalsIgnoreCase(uri.getScheme())||uri.getHost()==null||!uri.getHost().equals(connection.optString("host")))throw new IOException("Use uma URL rtsp:// com o mesmo IP da câmera configurada.");
        String user=connection.optString("username","");
        // Saved credentials stay in native code and never enter the preview UI.
        String authority=uri.getRawAuthority();
        if(authority.contains("@"))authority=authority.substring(authority.lastIndexOf('@')+1);
        if(!user.isEmpty())authority=Uri.encode(user)+":"+Uri.encode(password)+"@"+authority;
        return new java.net.URI("rtsp://"+authority+(uri.getRawPath()==null?"":uri.getRawPath())+(uri.getRawQuery()==null?"":"?"+uri.getRawQuery())).toASCIIString();
    }
    private String tracking(String desired)throws Exception{


        CameraHttp http=new CameraHttp(connection.optString("username"),password);String base="http://"+connection.getString("host")+"/cgi-bin/";
        if(desired!=null){tracking(null);JSONObject response=new JSONObject(http.request(base+"ptzctrl.cgi?post_aimode&"+desired,null,null));if(!response.optString("status").equals("200"))throw new IOException("Rastreamento recusado pela câmera.");}
        String text=http.request(base+"param.cgi?get_aimode",null,null);
        java.util.regex.Matcher m=java.util.regex.Pattern.compile("(?m)^get_aimode=(\\S+)").matcher(text);
        if(!m.find())throw new IOException("Modo de rastreamento não informado.");String mode=m.group(1);if(!mode.equals("Off")&&!mode.equals("Single_Track")&&!mode.equals("Frame_Track"))throw new IOException("Modo de tracking incompatível.");return mode;
    }
    synchronized JSONObject handle(String url,boolean post)throws Exception{
        if(!url.startsWith("/")||url.startsWith("//")||url.length()>4096)throw new IOException("Requisição inválida.");
        Uri u=Uri.parse("https://ptzvision.local"+url);String path=u.getPath();
        boolean controllerSlots="true".equals(param(u,"controller"));
        if(post&&path.equals("/settings")&&param(u,"mode").equals("pc")){
            String host=param(u,"host"),key=param(u,"password").trim().toLowerCase(java.util.Locale.ROOT);
            int port=integer(u,"port",1,65535);
            if(key.isEmpty()&&connection.optString("mode").equals("pc")&&host.equals(connection.optString("host"))&&port==connection.optInt("port"))key=password;
            if(!PcLink.privateHost(host)||!key.matches("[a-f0-9]{64}"))throw new IOException("Informe o IP local do computador e a chave de 64 caracteres exibida no PTZ Vision do PC.");
            JSONObject state=new JSONObject(PcLink.request(host,port,key,"/settings",false));
            JSONObject next=new JSONObject().put("mode","pc").put("host",host).put("port",port).put("runpu",state.getJSONObject("connection").optBoolean("runpu"));
            try{stop();}catch(Exception ignored){}
            save(next,presets,key);connection=next;password=key;moving.clear();driver();return settings();
        }
        if(connection.optString("mode").equals("pc")&&!(post&&path.equals("/settings"))){
            if(!post&&path.equals("/settings"))return settings();
            JSONObject result=remote(url,post);
            if(path.equals("/status")){
                result.put("remoteConnection",result.opt("connection"));
                JSONObject merged=new JSONObject(connection.toString());merged.put("runpu",result.getJSONObject("connection").optBoolean("runpu"));
                result.put("connection",merged).put("configured",true);
            }
            return result;
        }
        if(!post){
            if(path.equals("/settings"))return settings();
            if(path.equals("/presets"))return presetList(controllerSlots);
            if(path.equals("/stream")){if(onvif==null)throw new IOException("Selecione ONVIF.");return new JSONObject().put("uri",onvif.stream());}
            if(path.equals("/status")){
                JSONObject data=settings();boolean online=false,preset=false;String focus=null,failure=null,track=null;
                if(!prefs.contains("state"))return data.put("ptz",false).put("axes",new JSONArray(new boolean[]{false,false,false,false})).put("presetSupport",false).put("focus",JSONObject.NULL).put("tracking",JSONObject.NULL).put("failure","Configure o IP da câmera na aba Configurações.");
                try{if(onvif!=null){preset=onvif.position()!=null;}else{position(0,8);preset=true;try{focus=focusStatus();}catch(Exception ignored){}}online=true;}catch(Exception e){failure=message(e);}
                if(online)try{track=tracking(null);}catch(Exception ignored){} connection.put("runpu",track!=null);data.getJSONObject("connection").put("runpu",track!=null);
                return data.put("ptz",online).put("axes",new JSONArray(new boolean[]{online,online,online,online&&focus!=null})).put("presetSupport",online&&preset).put("focus",focus==null?JSONObject.NULL:focus).put("tracking",track==null?JSONObject.NULL:track).put("failure",failure==null?JSONObject.NULL:failure);
            }
            throw new IOException("Recurso desconhecido.");
        }
        if(path.equals("/stop")||path.equals("/release")){stop();return new JSONObject();}
        if(path.equals("/settings")){
            String host=param(u,"host"),mode=param(u,"mode");
            if(!ipv4(host)||!Arrays.asList("visca-tcp","visca-udp","visca-sony","onvif").contains(mode))throw new IOException("Confira o protocolo e o endereço IPv4.");
            JSONObject next=new JSONObject().put("host",host).put("mode",mode).put("port",integer(u,"port",1,65535)).put("runpu",param(u,"runpu").equals("true")).put("username",param(u,"username"));
            String stream=param(u,"streamUrl").trim();
            if(stream.length()>1024)throw new IOException("URL de vídeo muito longa.");
            if(!stream.isEmpty()){
                java.net.URI uri=new java.net.URI(stream);
                if(!"rtsp".equalsIgnoreCase(uri.getScheme())||!host.equals(uri.getHost())||uri.getRawUserInfo()!=null||uri.getFragment()!=null||uri.getPort()>65535||uri.getPort()==0)throw new IOException("Informe rtsp://IP:porta/caminho com o mesmo IP da câmera, sem usuário ou senha na URL.");
            }
            next.put("streamUrl",stream);
            if(param(u,"username").length()>128||param(u,"password").length()>256)throw new IOException("Credenciais muito longas.");
            if(mode.equals("visca-sony"))next.put("localPort",integer(u,"localPort",0,65535));
            if(mode.equals("onvif")){
                String endpoint=param(u,"endpoint"),profile=param(u,"profile");
                if(!endpoint.matches("/[A-Za-z0-9_./-]{1,150}")||profile.length()>100)throw new IOException("Caminho ou perfil ONVIF inválido.");
                next.put("endpoint",endpoint).put("profile",profile).put("secure",param(u,"secure").equals("true"));
            }
            String pw=param(u,"password");
            if(pw.isEmpty()&&!connection.optString("mode").equals("pc")&&host.equals(connection.optString("host"))&&param(u,"username").equals(connection.optString("username")))pw=password;
            if(param(u,"clearPassword").equals("true"))pw="";
            if(!moving.isEmpty())stop();
            if(stream.isEmpty()&&!mode.equals("onvif")){
                String detected=NetworkVideo.find(host,"/onvif/device_service",80,false,param(u,"username"),pw);
                if(!detected.isEmpty())next.put("streamUrl",detected);
            }
            if(!next.optBoolean("runpu")&&(!prefs.contains("state")||!host.equals(connection.optString("host")))){
                try{
                    String track=new CameraHttp(param(u,"username"),pw).request("http://"+host+"/cgi-bin/param.cgi?get_aimode",null,null);
                    if(track.matches("(?s).*get_aimode=(Off|Single_Track|Frame_Track).*"))next.put("runpu",true);
                }catch(Exception unsupported){}
            }
            if(!moving.isEmpty())stop();save(next,presets,pw);connection=next;password=pw;driver();return settings();
        }
        if(path.equals("/move")){
            String axis=param(u,"axis"),direction=param(u,"direction");
            String allowed=axis.equals("pan")?"left right up down stop":axis.equals("zoom")?"in out stop":axis.equals("focus")?"near far stop":"";
            if(!Arrays.asList(allowed.split(" ")).contains(direction)||allowed.isEmpty())throw new IOException("Movimento inválido.");
            int speed=integer(u,"speed",1,axis.equals("pan")?18:7);
            if(!direction.equals("stop"))moving.put(axis,System.currentTimeMillis());
            move(axis,direction,speed);if(direction.equals("stop"))moving.remove(axis);return new JSONObject();
        }
        if(path.equals("/joystick")){
            double x=Motion.value(param(u,"x")),y=Motion.value(param(u,"y")),z=Motion.value(param(u,"z"));
            boolean pan=x!=0||y!=0,zoom=z!=0;
            boolean hadPan=moving.containsKey("pan"),hadZoom=moving.containsKey("zoom");
            long now=System.currentTimeMillis();if(pan)moving.put("pan",now);if(zoom)moving.put("zoom",now);
            if(onvif!=null){
                if(pan||zoom||hadPan||hadZoom)onvif.vector(x,y,z);
                if(!pan)moving.remove("pan");if(!zoom)moving.remove("zoom");
            }else{
                Exception failure=null;
                try{if(pan||hadPan)visca.send(false,Motion.pan(x,y));if(!pan)moving.remove("pan");}catch(Exception e){failure=e;}
                try{if(zoom||hadZoom)visca.send(false,Motion.zoom(z));if(!zoom)moving.remove("zoom");}catch(Exception e){failure=e;}
                if(failure!=null)throw failure;
            }
            return new JSONObject();
        }
        if(path.equals("/focus")){
            String mode=param(u,"mode");if(onvif!=null||!Arrays.asList("auto","manual").contains(mode))throw new IOException("Modo de foco indisponível.");
            visca.send(true,1,4,0x38,mode.equals("auto")?2:3);String actual=focusStatus();if(!mode.equals(actual))throw new IOException("A câmera não confirmou o foco.");return new JSONObject().put("focus",actual);
        }
        if(path.equals("/tracking")){
            String mode=param(u,"mode");if(!Arrays.asList("Off","Single_Track","Frame_Track").contains(mode))throw new IOException("Modo inválido.");
            stop();String actual=tracking(mode);if(!mode.equals(actual))throw new IOException("A câmera não confirmou o rastreamento. Consulte novamente.");return new JSONObject().put("tracking",actual);
        }
        if(path.equals("/presets")||path.equals("/presets/recall")||path.equals("/presets/delete")){
            if(!param(u,"camera").equals(id()))throw new IOException("A conexão mudou. Abra Presets novamente.");
            String key=(controllerSlots?"controller:":"")+id();
            JSONArray next=new JSONArray(presets.toString());
            if(path.equals("/presets")){
                String name=param(u,"name").trim();if(name.isEmpty()||name.length()>60)throw new IOException("Digite um nome com até 60 caracteres.");
                if(controllerSlots&&!name.matches("Controladora [1-6]"))throw new IOException("Posição inválida.");
                for(int i=0;i<next.length();i++){
                    JSONObject p=next.getJSONObject(i);
                    if(!p.optString("camera").equals(key)||!p.optString("name").equalsIgnoreCase(name))continue;
                    if(!controllerSlots)throw new IOException("Já existe um preset com esse nome.");
                    next.remove(i);break;
                }
                stop();JSONObject p=new JSONObject().put("id",UUID.randomUUID().toString()).put("camera",key).put("name",name);
                if(onvif!=null){double[] pos=onvif.position();if(pos==null)throw new IOException("A câmera não fornece posição absoluta completa.");p.put("onvif",new JSONArray(pos));}
                else p.put("panTilt",new JSONArray(position(0,8))).put("zoom",new JSONArray(position(1,4)));
                next.put(p);
            }else{
                int index=-1;for(int i=0;i<next.length();i++){JSONObject p=next.getJSONObject(i);if(p.optString("camera").equals(key)&&p.optString("id").equals(param(u,"id"))){index=i;break;}}
                if(index<0)throw new IOException("Preset não encontrado.");
                if(path.endsWith("delete"))next.remove(index);
                else{
                    stop();JSONObject p=next.getJSONObject(index);
                    if(onvif!=null){JSONArray a=p.getJSONArray("onvif");onvif.recall(new double[]{a.getDouble(0),a.getDouble(1),a.getDouble(2)});}
                    else {JSONArray xy=p.getJSONArray("panTilt"),z=p.getJSONArray("zoom");int[] cmd=new int[13];cmd[0]=1;cmd[1]=6;cmd[2]=2;cmd[3]=8;cmd[4]=8;for(int i=0;i<8;i++)cmd[5+i]=xy.getInt(i);visca.send(false,cmd);visca.send(false,1,4,0x47,z.getInt(0),z.getInt(1),z.getInt(2),z.getInt(3));}
                    return presetList(controllerSlots);
                }
            }
            save(connection,next,password);presets=next;return presetList(controllerSlots);
        }
        throw new IOException("Comando desconhecido.");
    }
    static String message(Exception e){return e instanceof java.net.SocketTimeoutException?"Sem resposta da câmera. Confira IP, porta e Wi-Fi.":e.getMessage()==null?e.getClass().getSimpleName():e.getMessage();}
}

