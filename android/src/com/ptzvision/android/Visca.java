package com.ptzvision.android;

import java.io.*;
import java.net.*;
import java.nio.ByteBuffer;
import java.util.Arrays;

/** VISCA wire transport. No Android dependencies, tested with mock cameras. */
public final class Visca {
    private final String host, mode;
    private final int port, localPort;
    private int sequence;
    private boolean reset;
    public Visca(String host, int port, String mode, int localPort) {
        this.host=host; this.port=port; this.mode=mode; this.localPort=localPort;
    }
    public static byte[] frame(int... values) {
        byte[] b=new byte[values.length+2]; b[0]=(byte)0x81; b[b.length-1]=(byte)255;
        for(int i=0;i<values.length;i++) b[i+1]=(byte)values[i];
        return b;
    }
    private static byte[] parse(byte[] f, boolean inquiry) throws IOException {
        if(f.length<3 || (f[0]&15)!=0 || (f[f.length-1]&255)!=255) return null;
        int type=f[1]&240;
        if(type==0x60) throw new IOException("A câmera recusou o comando VISCA (código "+(f[2]&255)+").");
        return type==0x50 || (!inquiry && type==0x40) ? f : null;
    }
    public synchronized byte[] send(boolean inquiry, int... values) throws IOException {
        byte[] packet=frame(values);
        long deadline=System.nanoTime()+1_000_000_000L;
        if(mode.equals("visca-tcp")) {
            try(Socket s=new Socket()) {
                s.connect(new InetSocketAddress(host,port),800); s.setSoTimeout(800);
                s.getOutputStream().write(packet);
                ByteArrayOutputStream f=new ByteArrayOutputStream();
                while(System.nanoTime()<deadline) {
                    int b=s.getInputStream().read(); if(b<0) throw new EOFException("Conexão VISCA encerrada.");
                    f.write(b);
                    if(b==255) { byte[] result=parse(f.toByteArray(),inquiry); if(result!=null)return result; f.reset(); }
                    if(f.size()>64) f.reset();
                }
            }
        } else {
            boolean sony=mode.equals("visca-sony");
            try(DatagramSocket s=new DatagramSocket(null)) {
                s.setReuseAddress(false); s.bind(new InetSocketAddress(sony?localPort:0));
                s.connect(InetAddress.getByName(host),port); s.setSoTimeout(800);
                if(sony&&!reset) {
                    sendUdp(s,sony(0x0200,0,new byte[]{1}));
                    byte[] ack=receive(s);
                    if(ack.length!=9 || get16(ack,0)!=0x0201 || ack[8]!=1) throw new IOException("Sem confirmação de sequência Sony.");
                    reset=true; sequence=0;
                }
                int seq=sequence++;
                sendUdp(s,sony?sony(inquiry?0x0110:0x0100,seq,packet):packet);
                while(System.nanoTime()<deadline) {
                    byte[] b=receive(s);
                    if(sony) {
                        if(b.length<9 || get16(b,2)!=b.length-8)continue;
                        if(get16(b,0)==0x0201) {reset=false;throw new IOException("Sequência Sony reiniciada. Repita o comando.");}
                        if(get16(b,0)!=0x0111 || ByteBuffer.wrap(b,4,4).getInt()!=seq)continue;
                        b=Arrays.copyOfRange(b,8,b.length);
                    }
                    byte[] result=parse(b,inquiry); if(result!=null)return result;
                }
            }
        }
        throw new SocketTimeoutException("Sem resposta VISCA. Confira IP, porta e Wi-Fi.");
    }
    private static int get16(byte[] b,int i){return ((b[i]&255)<<8)|(b[i+1]&255);}
    private static byte[] sony(int type,int seq,byte[] p){return ByteBuffer.allocate(p.length+8).putShort((short)type).putShort((short)p.length).putInt(seq).put(p).array();}
    private static void sendUdp(DatagramSocket s,byte[] b)throws IOException{s.send(new DatagramPacket(b,b.length));}
    private static byte[] receive(DatagramSocket s)throws IOException{byte[] b=new byte[512];DatagramPacket p=new DatagramPacket(b,b.length);s.receive(p);return Arrays.copyOf(b,p.getLength());}
}
